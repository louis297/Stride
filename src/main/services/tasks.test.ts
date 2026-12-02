import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/client'
import { projects, taskTags, tasks } from '../db/schema'
import { MIGRATIONS, memoryDb } from '../test/db'
import { completeProject, createProject, deleteProject, listProjects } from './projects'
import { createTag } from './tags'
import {
  createSequence,
  createTask,
  deleteTask,
  getTask,
  listMatrix,
  listOverdue,
  listScheduled,
  listSubtasks,
  listTasks,
  listUnscheduled,
  moveTask,
  reorderBacklog,
  reorderDay,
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

describe('scheduled and overdue lists', () => {
  it('lists open and done tasks in a date range, by date then day order', () => {
    createTask(db, { title: 'before', scheduledDate: '2026-11-29' })
    createTask(db, { title: 'tue-1', scheduledDate: '2026-12-01' })
    createTask(db, { title: 'mon', scheduledDate: '2026-11-30' })
    const done = createTask(db, { title: 'tue-2', scheduledDate: '2026-12-01' })
    updateTask(db, done.id, { status: 'done' })
    const archived = createTask(db, { title: 'archived', scheduledDate: '2026-12-01' })
    updateTask(db, archived.id, { status: 'archived' })
    createTask(db, { title: 'sun', scheduledDate: '2026-12-06' })
    createTask(db, { title: 'after', scheduledDate: '2026-12-07' })
    createTask(db, { title: 'unscheduled' })

    expect(titles(listScheduled(db, '2026-11-30', '2026-12-06'))).toEqual([
      'mon',
      'tue-1',
      'tue-2',
      'sun'
    ])
  })

  it('hides recurring tasks and tasks of completed or deleted projects', () => {
    const completed = createProject(db, { name: 'Completed' })
    const deleted = createProject(db, { name: 'Deleted' })
    const date = '2026-12-01'
    createTask(db, { title: 'visible', scheduledDate: date })
    createTask(db, { title: 'completed project', projectId: completed.id, scheduledDate: date })
    createTask(db, { title: 'deleted project', projectId: deleted.id, scheduledDate: date })
    const recurring = createTask(db, { title: 'recurring', scheduledDate: date })
    db.update(tasks).set({ isRecurring: true }).where(eq(tasks.id, recurring.id)).run()
    db.update(projects).set({ status: 'completed' }).where(eq(projects.id, completed.id)).run()
    db.update(projects).set({ deletedAt: '2026-12-01T00:00:00Z' }).where(eq(projects.id, deleted.id)).run()

    expect(titles(listScheduled(db, date, date))).toEqual(['visible'])
    expect(titles(listOverdue(db, '2026-12-02'))).toEqual(['visible'])
  })

  it('lists overdue tasks: open, dated before today, oldest first', () => {
    createTask(db, { title: 'yesterday', scheduledDate: '2026-12-01' })
    createTask(db, { title: 'last month', scheduledDate: '2026-11-15' })
    createTask(db, { title: 'today', scheduledDate: '2026-12-02' })
    const done = createTask(db, { title: 'done', scheduledDate: '2026-11-20' })
    updateTask(db, done.id, { status: 'done' })
    createTask(db, { title: 'undated' })

    expect(titles(listOverdue(db, '2026-12-02'))).toEqual(['last month', 'yesterday'])
  })

  it('validates dates', () => {
    expect(() => listScheduled(db, '2026-12', '2026-12-07')).toThrow(/Invalid/)
    expect(() => listOverdue(db, 'today')).toThrow(/Invalid/)
  })
})

describe('reorderDay', () => {
  const day = '2026-12-01'
  const onDay = () => titles(listScheduled(db, day, day))

  it('reorders the tasks of one day without touching other days', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((title) => createTask(db, { title, scheduledDate: day }))
    const other = createTask(db, { title: 'other', scheduledDate: '2026-12-02' })
    reorderDay(db, day, [c.id, a.id, b.id])
    expect(onDay()).toEqual(['c', 'a', 'b'])
    expect(getTask(db, other.id)?.dayOrder).toBe(other.dayOrder)
  })

  it('reorders a visible subset (e.g. a filtered week view)', () => {
    const p = createProject(db, { name: 'P' })
    const a = createTask(db, { title: 'a', projectId: p.id, scheduledDate: day })
    createTask(db, { title: 'x', scheduledDate: day })
    const b = createTask(db, { title: 'b', projectId: p.id, scheduledDate: day })
    reorderDay(db, day, [b.id, a.id])
    expect(onDay()).toEqual(['b', 'x', 'a'])
  })

  it('ignores ids from other days', () => {
    const a = createTask(db, { title: 'a', scheduledDate: day })
    const b = createTask(db, { title: 'b', scheduledDate: day })
    const other = createTask(db, { title: 'other', scheduledDate: '2026-12-02' })
    reorderDay(db, day, [b.id, other.id, a.id])
    expect(onDay()).toEqual(['b', 'a'])
    expect(getTask(db, other.id)?.scheduledDate).toBe('2026-12-02')
  })
})

describe('moveTask', () => {
  const mon = '2026-11-30'
  const tue = '2026-12-01'
  const onDay = (date: string) => titles(listScheduled(db, date, date))

  it('moves a task to another day at the requested position', () => {
    const t = createTask(db, { title: 't', scheduledDate: mon })
    const [a, b] = ['a', 'b'].map((title) => createTask(db, { title, scheduledDate: tue }))
    const moved = moveTask(db, { id: t.id, date: tue, orderedIds: [a.id, t.id, b.id] })
    expect(moved.scheduledDate).toBe(tue)
    expect(onDay(tue)).toEqual(['a', 't', 'b'])
    expect(onDay(mon)).toEqual([])
  })

  it('appends to the end of the day without orderedIds', () => {
    createTask(db, { title: 'a', scheduledDate: tue })
    const t = createTask(db, { title: 't', scheduledDate: mon })
    createTask(db, { title: 'b', scheduledDate: tue })
    moveTask(db, { id: t.id, date: tue })
    expect(onDay(tue)).toEqual(['a', 'b', 't'])
  })

  it('schedules a backlog task (drag from Unscheduled into a day)', () => {
    const a = createTask(db, { title: 'a', scheduledDate: tue })
    const t = createTask(db, { title: 't' })
    moveTask(db, { id: t.id, date: tue, orderedIds: [t.id, a.id] })
    expect(onDay(tue)).toEqual(['t', 'a'])
    expect(titles(listUnscheduled(db))).toEqual([])
  })

  it('unschedules a task into the backlog at the requested position', () => {
    const [a, b] = ['a', 'b'].map((title) => createTask(db, { title }))
    const t = createTask(db, { title: 't', scheduledDate: tue })
    const moved = moveTask(db, { id: t.id, date: null, orderedIds: [a.id, t.id, b.id] })
    expect(moved.scheduledDate).toBeNull()
    expect(titles(listUnscheduled(db))).toEqual(['a', 't', 'b'])
    expect(onDay(tue)).toEqual([])
  })

  it('places a task among a visible subset of the backlog', () => {
    const p = createProject(db, { name: 'P' })
    const a = createTask(db, { title: 'a', projectId: p.id })
    createTask(db, { title: 'x' })
    const b = createTask(db, { title: 'b', projectId: p.id })
    const t = createTask(db, { title: 't', projectId: p.id, scheduledDate: tue })
    moveTask(db, { id: t.id, date: null, orderedIds: [a.id, t.id, b.id] })
    expect(titles(listUnscheduled(db))).toEqual(['a', 'x', 't', 'b'])
  })

  it('reorders within the same day', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((title) => createTask(db, { title, scheduledDate: tue }))
    moveTask(db, { id: c.id, date: tue, orderedIds: [c.id, a.id, b.id] })
    expect(onDay(tue)).toEqual(['c', 'a', 'b'])
  })

  it('rejects recurring tasks, bad dates and inconsistent orders', () => {
    const t = createTask(db, { title: 't' })
    expect(() => moveTask(db, { id: t.id, date: '12/01/2026' })).toThrow(/Invalid/)
    expect(() => moveTask(db, { id: t.id, date: tue, orderedIds: [] })).toThrow(/must include/)
    expect(() => moveTask(db, { id: 'missing', date: tue })).toThrow(/not found/)
    db.update(tasks).set({ isRecurring: true }).where(eq(tasks.id, t.id)).run()
    expect(() => moveTask(db, { id: t.id, date: tue })).toThrow(/Recurring/)
  })
})

describe('subtasks', () => {
  const status = (id: string) => getTask(db, id)?.status

  it('creates a subtask that follows its parent project', () => {
    const p1 = createProject(db, { name: 'P1' })
    const p2 = createProject(db, { name: 'P2' })
    const parent = createTask(db, { title: 'parent', projectId: p1.id })
    const sub = createTask(db, { title: 'sub', parentId: parent.id, projectId: p2.id })
    expect(sub).toMatchObject({ parentId: parent.id, projectId: p1.id, parentTitle: 'parent' })
    expect(getTask(db, parent.id)).toMatchObject({ subtaskCount: 1, openSubtaskCount: 1 })
  })

  it('allows only one level', () => {
    const parent = createTask(db, { title: 'parent' })
    const sub = createTask(db, { title: 'sub', parentId: parent.id })
    expect(() => createTask(db, { title: 'x', parentId: sub.id })).toThrow(/cannot have subtasks/)
    expect(() => createTask(db, { title: 'x', parentId: 'missing' })).toThrow(/not found/)
  })

  it('lists subtasks in creation order', () => {
    const parent = createTask(db, { title: 'parent' })
    for (const title of ['one', 'two', 'three']) createTask(db, { title, parentId: parent.id })
    createTask(db, { title: 'unrelated' })
    expect(titles(listSubtasks(db, parent.id))).toEqual(['one', 'two', 'three'])
  })

  it('completes the parent when all subtasks are finished and one is done (7.1)', () => {
    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    const b = createTask(db, { title: 'b', parentId: parent.id })
    updateTask(db, a.id, { status: 'done' })
    expect(status(parent.id)).toBe('todo')
    updateTask(db, b.id, { status: 'archived' })
    expect(status(parent.id)).toBe('done')
    expect(getTask(db, parent.id)?.completedAt).not.toBeNull()
  })

  it('does not complete the parent when all subtasks are archived', () => {
    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    updateTask(db, a.id, { status: 'archived' })
    expect(status(parent.id)).toBe('todo')
  })

  it('reopens a done parent when a subtask is reopened or added (7.1)', () => {
    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    updateTask(db, a.id, { status: 'done' })
    expect(status(parent.id)).toBe('done')

    updateTask(db, a.id, { status: 'todo' })
    expect(status(parent.id)).toBe('todo')
    expect(getTask(db, parent.id)?.completedAt).toBeNull()

    updateTask(db, a.id, { status: 'done' })
    expect(status(parent.id)).toBe('done')
    createTask(db, { title: 'b', parentId: parent.id })
    expect(status(parent.id)).toBe('todo')
  })

  it('refuses to complete a parent with open subtasks unless asked to complete them (7.1)', () => {
    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    const b = createTask(db, { title: 'b', parentId: parent.id })
    updateTask(db, b.id, { status: 'archived' })

    expect(() => updateTask(db, parent.id, { status: 'done' })).toThrow(/1 open subtask/)
    expect(status(parent.id)).toBe('todo')

    updateTask(db, parent.id, { status: 'done', completeSubtasks: true })
    expect(status(parent.id)).toBe('done')
    expect(status(a.id)).toBe('done')
    expect(status(b.id)).toBe('archived')
  })

  it('completes a task without subtasks normally, and lets a parent be reopened by hand', () => {
    const plain = createTask(db, { title: 'plain' })
    expect(updateTask(db, plain.id, { status: 'done' }).status).toBe('done')

    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    updateTask(db, a.id, { status: 'done' })
    expect(updateTask(db, parent.id, { status: 'todo' }).status).toBe('todo')
  })

  it('completes the parent when the last open subtask is deleted', () => {
    const parent = createTask(db, { title: 'parent' })
    const a = createTask(db, { title: 'a', parentId: parent.id })
    const b = createTask(db, { title: 'b', parentId: parent.id })
    updateTask(db, a.id, { status: 'done' })
    deleteTask(db, b.id)
    expect(status(parent.id)).toBe('done')
    expect(getTask(db, parent.id)).toMatchObject({ subtaskCount: 1, openSubtaskCount: 0 })
  })

  it('shows subtasks with their parent title in day lists', () => {
    const parent = createTask(db, { title: 'Book' })
    createTask(db, { title: 'Chapter 1', parentId: parent.id, scheduledDate: '2026-12-01' })
    expect(listScheduled(db, '2026-12-01', '2026-12-01')[0]).toMatchObject({
      title: 'Chapter 1',
      parentTitle: 'Book'
    })
  })
})

describe('createSequence', () => {
  it('creates numbered tasks in Unscheduled, in numbering order (7.2)', () => {
    createTask(db, { title: 'existing' })
    const tag = createTag(db, { name: 'reading' })
    const p = createProject(db, { name: 'P' })
    const created = createSequence(db, {
      name: 'A',
      count: 3,
      projectId: p.id,
      tagIds: [tag.id]
    })
    expect(titles(created)).toEqual(['A_1', 'A_2', 'A_3'])
    expect(titles(listUnscheduled(db))).toEqual(['existing', 'A_1', 'A_2', 'A_3'])
    for (const t of created) {
      expect(t).toMatchObject({ projectId: p.id, tagIds: [tag.id], scheduledDate: null, parentId: null })
    }
  })

  it('uses the template, start number and zero padding', () => {
    const created = createSequence(db, {
      name: '',
      count: 2,
      startNumber: 9,
      template: 'Chapter {n}',
      zeroPad: true
    })
    expect(titles(created)).toEqual(['Chapter 09', 'Chapter 10'])
  })

  it('creates the tasks as subtasks of a parent, in order', () => {
    const p = createProject(db, { name: 'P' })
    const parent = createTask(db, { title: 'Course', projectId: p.id })
    createSequence(db, { name: 'Lecture', count: 12, template: '{name} {n}', parentId: parent.id })
    const subs = listSubtasks(db, parent.id)
    expect(titles(subs)).toEqual(Array.from({ length: 12 }, (_, i) => `Lecture ${i + 1}`))
    expect(subs.every((t) => t.projectId === p.id)).toBe(true)
    expect(getTask(db, parent.id)?.subtaskCount).toBe(12)
  })

  it('auto-schedules with an interval and weekend skipping', () => {
    const created = createSequence(db, {
      name: 'A',
      count: 3,
      schedule: { startDate: '2026-12-04', everyDays: 1, skipWeekends: true }
    })
    expect(created.map((t) => t.scheduledDate)).toEqual(['2026-12-04', '2026-12-07', '2026-12-08'])
    expect(titles(listUnscheduled(db))).toEqual([])
  })

  it('creates nothing when the input is invalid', () => {
    expect(() => createSequence(db, { name: 'A', count: 0 })).toThrow(/Count/)
    expect(() => createSequence(db, { name: 'A', count: 2, template: 'x' })).toThrow(/\{n\}/)
    expect(() =>
      createSequence(db, { name: 'A', count: 2, schedule: { startDate: 'bad', everyDays: 1, skipWeekends: false } })
    ).toThrow(/Invalid/)
    expect(() => createSequence(db, { name: 'A', count: 2, tagIds: ['missing'] })).toThrow(/tags/)
    expect(listTasks(db)).toEqual([])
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

describe('recurring tasks (design 5)', () => {
  const rule = { type: 'weekly' as const, weekdays: [3, 1, 3], start: '2026-12-01' }

  it('creates a recurring task with a normalized rule and no date', () => {
    const task = createTask(db, { title: 'Gym', recurrenceRule: rule })
    expect(task).toMatchObject({
      isRecurring: true,
      recurrenceRule: { type: 'weekly', weekdays: [1, 3], start: '2026-12-01' },
      scheduledDate: null
    })
    expect(() => createTask(db, { title: 'X', recurrenceRule: rule, scheduledDate: '2026-12-02' })).toThrow(
      /no date/
    )
    expect(() => createTask(db, { title: 'X', recurrenceRule: { ...rule, weekdays: [] } })).toThrow(/weekday/)
  })

  it('subtasks cannot be recurring (design 3.3)', () => {
    const parent = createTask(db, { title: 'Parent' })
    expect(() => createTask(db, { title: 'Sub', parentId: parent.id, recurrenceRule: rule })).toThrow(
      /Subtasks cannot be recurring/
    )
    const sub = createTask(db, { title: 'Sub', parentId: parent.id })
    expect(() => updateTask(db, sub.id, { recurrenceRule: rule })).toThrow(/Subtasks cannot be recurring/)
    // ... but a recurring task may have subtasks.
    expect(updateTask(db, parent.id, { recurrenceRule: rule }).isRecurring).toBe(true)
  })

  it('turning recurrence on clears the date; recurring tasks leave the day lists and Unscheduled', () => {
    const task = createTask(db, { title: 'Habit', scheduledDate: '2026-12-01' })
    const recurring = updateTask(db, task.id, { recurrenceRule: { type: 'daily', start: '2026-12-01' } })
    expect(recurring).toMatchObject({ isRecurring: true, scheduledDate: null })
    expect(listScheduled(db, '2026-11-01', '2026-12-31')).toEqual([])
    expect(listOverdue(db, '2026-12-31')).toEqual([])
    expect(listUnscheduled(db)).toEqual([])
  })

  it('recurring tasks cannot get a date', () => {
    const task = createTask(db, { title: 'Habit', recurrenceRule: rule })
    expect(() => updateTask(db, task.id, { scheduledDate: '2026-12-02' })).toThrow(/no date/)
    expect(() => moveTask(db, { id: task.id, date: '2026-12-02' })).toThrow(/rule/)
    // Clearing an (already empty) date is harmless.
    expect(updateTask(db, task.id, { scheduledDate: null }).scheduledDate).toBeNull()
  })

  it('editing the rule keeps it recurring; null turns it into a normal task at the end of Unscheduled', () => {
    const backlog = createTask(db, { title: 'Backlog' })
    const task = createTask(db, { title: 'Habit', recurrenceRule: rule })
    const edited = updateTask(db, task.id, {
      recurrenceRule: { type: 'interval', every: 2, start: '2026-12-05', end: '2027-01-01' }
    })
    expect(edited.recurrenceRule).toEqual({ type: 'interval', every: 2, start: '2026-12-05', end: '2027-01-01' })

    const normal = updateTask(db, task.id, { recurrenceRule: null })
    expect(normal).toMatchObject({ isRecurring: false, recurrenceRule: null, scheduledDate: null })
    expect(titles(listUnscheduled(db))).toEqual(['Backlog', 'Habit'])
    expect(backlog.backlogOrder).toBeLessThan(normal.backlogOrder)

    // Off and dated in one update.
    const again = updateTask(db, task.id, { recurrenceRule: rule })
    expect(updateTask(db, again.id, { recurrenceRule: null, scheduledDate: '2026-12-03' })).toMatchObject({
      isRecurring: false,
      scheduledDate: '2026-12-03'
    })
  })

  it('a recurring parent is never completed by its subtasks', () => {
    const parent = createTask(db, { title: 'Course', recurrenceRule: rule })
    const sub = createTask(db, { title: 'Lesson', parentId: parent.id })
    updateTask(db, sub.id, { status: 'done' })
    expect(getTask(db, parent.id)!.status).toBe('todo')
  })
})

describe('progress settings (design 6)', () => {
  it('stores unit and target, trimming the unit', () => {
    const task = createTask(db, { title: 'Book' })
    expect(task).toMatchObject({ hasProgress: false, progressUnit: null, progressTarget: null, progressTotal: 0 })
    const on = updateTask(db, task.id, { hasProgress: true, progressUnit: ' pages ', progressTarget: 300 })
    expect(on).toMatchObject({ hasProgress: true, progressUnit: 'pages', progressTarget: 300 })
    expect(updateTask(db, task.id, { progressUnit: '  ', progressTarget: null })).toMatchObject({
      progressUnit: null,
      progressTarget: null
    })
    // Turning progress off keeps the settings (and records).
    expect(updateTask(db, task.id, { hasProgress: false }).hasProgress).toBe(false)
  })

  it('rejects non-positive targets', () => {
    const task = createTask(db, { title: 'Book' })
    expect(() => updateTask(db, task.id, { progressTarget: 0 })).toThrow(/positive/)
    expect(() => updateTask(db, task.id, { progressTarget: -5 })).toThrow(/positive/)
    expect(() => createTask(db, { title: 'X', progressTarget: Number.POSITIVE_INFINITY })).toThrow(/positive/)
  })

  it('subtasks can track progress', () => {
    const parent = createTask(db, { title: 'Parent' })
    expect(createTask(db, { title: 'Sub', parentId: parent.id, hasProgress: true }).hasProgress).toBe(true)
  })
})

describe('matrix list (design 4.5)', () => {
  it('lists open tasks only, including subtasks and recurring tasks', () => {
    const open = createTask(db, { title: 'open', urgent: true })
    const parent = createTask(db, { title: 'parent' })
    const sub = createTask(db, { title: 'sub', parentId: parent.id, important: true })
    const recurring = createTask(db, {
      title: 'recurring',
      recurrenceRule: { type: 'daily', start: '2026-12-01' }
    })
    const done = createTask(db, { title: 'done' })
    updateTask(db, done.id, { status: 'done' })
    const archived = createTask(db, { title: 'archived' })
    updateTask(db, archived.id, { status: 'archived' })

    const ids = listMatrix(db).map((t) => t.id)
    expect(ids.sort()).toEqual([open.id, parent.id, sub.id, recurring.id].sort())
    const listedSub = listMatrix(db).find((t) => t.id === sub.id)!
    expect(listedSub).toMatchObject({ parentTitle: 'parent', important: true, urgent: false })
  })

  it('hides tasks of completed and deleted projects', () => {
    const active = createProject(db, { name: 'Active' })
    const completed = createProject(db, { name: 'Completed' })
    const deleted = createProject(db, { name: 'Deleted' })
    createTask(db, { title: 'a', projectId: active.id })
    const c = createTask(db, { title: 'c', projectId: completed.id })
    const d = createTask(db, { title: 'd', projectId: deleted.id })
    updateTask(db, c.id, { status: 'done' })
    updateTask(db, d.id, { status: 'done' })
    completeProject(db, completed.id)
    deleteProject(db, deleted.id)
    // Reopened tasks of finished projects still stay out of the matrix.
    updateTask(db, c.id, { status: 'todo' })
    updateTask(db, d.id, { status: 'todo' })
    expect(titles(listMatrix(db))).toEqual(['a'])
  })

  it('orders dated tasks by date first, then the rest in backlog order', () => {
    createTask(db, { title: 'undated 1' })
    createTask(db, { title: 'late', scheduledDate: '2026-12-10' })
    createTask(db, { title: 'undated 2' })
    createTask(db, { title: 'early', scheduledDate: '2026-12-03' })
    expect(titles(listMatrix(db))).toEqual(['early', 'late', 'undated 1', 'undated 2'])
  })

  it('moves a task between quadrants by updating urgent / important', () => {
    const t = createTask(db, { title: 't' })
    expect(t).toMatchObject({ urgent: false, important: false })
    expect(updateTask(db, t.id, { urgent: true, important: true })).toMatchObject({
      urgent: true,
      important: true
    })
  })
})
