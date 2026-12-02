import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/client'
import { projects, taskTags, tasks } from '../db/schema'
import { MIGRATIONS, memoryDb } from '../test/db'
import { createProject, listProjects } from './projects'
import { createTag } from './tags'
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  listUnscheduled,
  reorderBacklog,
  updateTask
} from './tasks'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

const titles = (list: { title: string }[]) => list.map((t) => t.title)

describe('task CRUD', () => {
  it('creates a task with project and tags', () => {
    const project = createProject(db, { name: 'Home' })
    const a = createTag(db, { name: 'a' })
    const b = createTag(db, { name: 'b' })
    const task = createTask(db, {
      title: '  Fix sink ',
      projectId: project.id,
      tagIds: [a.id, b.id, a.id]
    })
    expect(task).toMatchObject({
      title: 'Fix sink',
      projectId: project.id,
      status: 'todo',
      scheduledDate: null,
      urgent: false,
      important: false,
      isRecurring: false
    })
    expect(task.tagIds.sort()).toEqual([a.id, b.id].sort())
  })

  it('validates input', () => {
    expect(() => createTask(db, { title: '' })).toThrow(/cannot be empty/)
    expect(() => createTask(db, { title: 'x', scheduledDate: '2026/12/01' })).toThrow(/Invalid/)
    expect(() => createTask(db, { title: 'x', tagIds: ['nope'] })).toThrow(/tags do not exist/)
    expect(() => createTask(db, { title: 'x', projectId: 'nope' })).toThrow(/not found/)
  })

  it('updates fields, tags and status', () => {
    const tag = createTag(db, { name: 't' })
    const task = createTask(db, { title: 'x', tagIds: [tag.id] })

    const updated = updateTask(db, task.id, {
      title: 'y',
      notes: '**md**',
      urgent: true,
      tagIds: []
    })
    expect(updated).toMatchObject({ title: 'y', notes: '**md**', urgent: true, tagIds: [] })

    const done = updateTask(db, task.id, { status: 'done' })
    expect(done.status).toBe('done')
    expect(done.completedAt).not.toBeNull()

    const reopened = updateTask(db, task.id, { status: 'todo' })
    expect(reopened.completedAt).toBeNull()
  })

  it('cascades project changes to subtasks', () => {
    const p1 = createProject(db, { name: 'P1' })
    const p2 = createProject(db, { name: 'P2' })
    const parent = createTask(db, { title: 'parent', projectId: p1.id })
    // Subtask creation UI arrives in M3; insert directly for now.
    db.insert(tasks)
      .values({ id: 'sub', title: 'sub', projectId: p1.id, parentId: parent.id })
      .run()

    updateTask(db, parent.id, { projectId: p2.id })
    expect(getTask(db, 'sub')?.projectId).toBe(p2.id)
    expect(() => updateTask(db, 'sub', { projectId: p1.id })).toThrow(/follows its parent/)
  })

  it('deletes a task together with subtasks and tag links', () => {
    const tag = createTag(db, { name: 't' })
    const parent = createTask(db, { title: 'parent', tagIds: [tag.id] })
    db.insert(tasks).values({ id: 'sub', title: 'sub', parentId: parent.id }).run()

    deleteTask(db, parent.id)
    expect(getTask(db, parent.id)).toBeNull()
    expect(getTask(db, 'sub')).toBeNull()
    expect(db.select().from(taskTags).where(eq(taskTags.taskId, parent.id)).all()).toEqual([])
  })

  it('filters by project and tag', () => {
    const p = createProject(db, { name: 'P' })
    const tag = createTag(db, { name: 't' })
    createTask(db, { title: 'in project', projectId: p.id })
    createTask(db, { title: 'tagged', tagIds: [tag.id] })
    createTask(db, { title: 'both', projectId: p.id, tagIds: [tag.id] })

    expect(titles(listTasks(db, { projectId: p.id })).sort()).toEqual(['both', 'in project'])
    expect(titles(listTasks(db, { tagId: tag.id })).sort()).toEqual(['both', 'tagged'])
    expect(listTasks(db)).toHaveLength(3)
  })
})

describe('unscheduled list', () => {
  it('contains only open, undated, non-recurring tasks of active projects', () => {
    const active = createProject(db, { name: 'Active' })
    const completed = createProject(db, { name: 'Completed' })

    createTask(db, { title: 'inbox' })
    createTask(db, { title: 'active project', projectId: active.id })
    createTask(db, { title: 'scheduled', scheduledDate: '2026-12-01' })
    const done = createTask(db, { title: 'done' })
    updateTask(db, done.id, { status: 'done' })
    const recurring = createTask(db, { title: 'recurring' })
    db.update(tasks).set({ isRecurring: true }).where(eq(tasks.id, recurring.id)).run()
    createTask(db, { title: 'completed project', projectId: completed.id })
    // Project completion flow arrives in M5; set the status directly.
    db.update(projects).set({ status: 'completed' }).where(eq(projects.id, completed.id)).run()

    expect(titles(listUnscheduled(db))).toEqual(['inbox', 'active project'])
  })

  it('returns a task to the end of the backlog when its date is cleared', () => {
    const a = createTask(db, { title: 'a', scheduledDate: '2026-12-01' })
    createTask(db, { title: 'b' })
    createTask(db, { title: 'c' })
    updateTask(db, a.id, { scheduledDate: null })
    expect(titles(listUnscheduled(db))).toEqual(['b', 'c', 'a'])
  })
})

describe('reorderBacklog', () => {
  it('reorders the whole list', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((title) => createTask(db, { title }))
    reorderBacklog(db, [c.id, a.id, b.id])
    expect(titles(listUnscheduled(db))).toEqual(['c', 'a', 'b'])
  })

  it('reorders a subset (one project group) without disturbing other tasks', () => {
    const p = createProject(db, { name: 'P' })
    const a = createTask(db, { title: 'a', projectId: p.id })
    createTask(db, { title: 'x' })
    const b = createTask(db, { title: 'b', projectId: p.id })
    createTask(db, { title: 'y' })
    const c = createTask(db, { title: 'c', projectId: p.id })

    reorderBacklog(db, [c.id, b.id, a.id])
    expect(titles(listUnscheduled(db))).toEqual(['c', 'x', 'b', 'y', 'a'])
  })

  it('keeps distinct orders even if stored orders collide', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((title) => createTask(db, { title }))
    db.update(tasks).set({ backlogOrder: 5 }).run()
    reorderBacklog(db, [b.id, c.id, a.id])
    expect(titles(listUnscheduled(db))).toEqual(['b', 'c', 'a'])
  })

  it('ignores ids that are not in the backlog', () => {
    const a = createTask(db, { title: 'a' })
    const b = createTask(db, { title: 'b' })
    reorderBacklog(db, [b.id, 'missing', a.id])
    expect(titles(listUnscheduled(db))).toEqual(['b', 'a'])
  })
})

describe('persistence', () => {
  it('keeps data across reopening the database file (M1 acceptance)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stride-test-'))
    const file = join(dir, 'stride.db')
    try {
      const first = openDb(file, MIGRATIONS)
      const project = createProject(first.db, { name: 'Persisted' })
      const tag = createTag(first.db, { name: 'kept' })
      const task = createTask(first.db, {
        title: 'survives restart',
        projectId: project.id,
        tagIds: [tag.id]
      })
      first.close()

      // Reopening re-runs the migrator, which must be a no-op.
      const second = openDb(file, MIGRATIONS)
      expect(listProjects(second.db).map((p) => p.name)).toEqual(['Persisted'])
      expect(getTask(second.db, task.id)).toMatchObject({
        title: 'survives restart',
        projectId: project.id,
        tagIds: [tag.id]
      })
      second.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
