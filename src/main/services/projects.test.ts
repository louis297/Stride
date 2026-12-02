import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { memoryDb } from '../test/db'
import {
  completeProject,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  reopenProject,
  updateProject
} from './projects'
import {
  createTask,
  getTask,
  listMatrix,
  listScheduled,
  listTasks,
  listUnscheduled,
  updateTask
} from './tasks'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

describe('projects', () => {
  it('creates projects in sidebar order', () => {
    const a = createProject(db, { name: 'Alpha' })
    const b = createProject(db, { name: '  Beta  ', color: '#f00' })
    expect(b.name).toBe('Beta')
    expect(b.status).toBe('active')
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder)
    expect(listProjects(db).map((p) => p.name)).toEqual(['Alpha', 'Beta'])
  })

  it('rejects empty names', () => {
    expect(() => createProject(db, { name: '   ' })).toThrow(/cannot be empty/)
  })

  it('updates name and color', () => {
    const p = createProject(db, { name: 'Old' })
    const updated = updateProject(db, p.id, { name: 'New', color: '#0f0' })
    expect(updated).toMatchObject({ name: 'New', color: '#0f0' })
  })

  it('soft-deletes a project without open tasks', () => {
    const p = createProject(db, { name: 'Done soon' })
    const t = createTask(db, { title: 'x', projectId: p.id })
    updateTask(db, t.id, { status: 'done' })

    expect(deleteProject(db, p.id)).toEqual({ ok: true })
    expect(listProjects(db)).toHaveLength(0)
    // Tasks of a deleted project are hidden everywhere.
    expect(listTasks(db)).toHaveLength(0)
  })

  it('cannot assign tasks to a deleted project', () => {
    const p = createProject(db, { name: 'Gone' })
    deleteProject(db, p.id)
    expect(() => createTask(db, { title: 't', projectId: p.id })).toThrow(/not found/)
  })
})

/** Status of a task by id. */
const statusOf = (id: string) => getTask(db, id)?.status

describe('complete project (design 7.3)', () => {
  it('completes a project without tasks', () => {
    const p = createProject(db, { name: 'Empty' })
    const result = completeProject(db, p.id)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.status).toBe('completed')
    expect(result.project.completedAt).not.toBeNull()
    // Still listed (in the sidebar's Completed section).
    expect(listProjects(db).map((x) => x.status)).toEqual(['completed'])
  })

  it('completes a project whose tasks are all finished', () => {
    const p = createProject(db, { name: 'P' })
    const a = createTask(db, { title: 'a', projectId: p.id })
    const b = createTask(db, { title: 'b', projectId: p.id })
    updateTask(db, a.id, { status: 'done' })
    updateTask(db, b.id, { status: 'archived' })
    expect(completeProject(db, p.id).ok).toBe(true)
    expect(statusOf(a.id)).toBe('done')
    expect(statusOf(b.id)).toBe('archived')
  })

  it('refuses while todo tasks remain, counting subtasks', () => {
    const p = createProject(db, { name: 'Busy' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    createTask(db, { title: 'sub', parentId: parent.id })
    const done = createTask(db, { title: 'done', projectId: p.id })
    updateTask(db, done.id, { status: 'done' })

    expect(completeProject(db, p.id)).toEqual({ ok: false, openTaskCount: 2 })
    expect(getProject(db, p.id)?.status).toBe('active')
    expect(statusOf(parent.id)).toBe('todo')
  })

  it('archives the remaining tasks, then completes', () => {
    const p = createProject(db, { name: 'P' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    const sub = createTask(db, { title: 'sub', parentId: parent.id })
    const recurring = createTask(db, {
      title: 'daily',
      projectId: p.id,
      recurrenceRule: { type: 'daily', start: '2026-12-01' }
    })
    const done = createTask(db, { title: 'done', projectId: p.id })
    updateTask(db, done.id, { status: 'done' })

    const result = completeProject(db, p.id, { remaining: { action: 'archive' } })
    expect(result.ok).toBe(true)
    expect(getProject(db, p.id)?.status).toBe('completed')
    expect([parent.id, sub.id, recurring.id].map(statusOf)).toEqual(['archived', 'archived', 'archived'])
    expect(getTask(db, sub.id)?.completedAt).not.toBeNull()
    expect(statusOf(done.id)).toBe('done')
  })

  it('moves the remaining tasks (with subtasks) to another project, then completes', () => {
    const p = createProject(db, { name: 'Old' })
    const target = createProject(db, { name: 'New' })
    const open = createTask(db, { title: 'open', projectId: p.id })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    const openSub = createTask(db, { title: 'open sub', parentId: parent.id })
    const doneSub = createTask(db, { title: 'done sub', parentId: parent.id })
    updateTask(db, doneSub.id, { status: 'done' })
    const finished = createTask(db, { title: 'finished', projectId: p.id })
    updateTask(db, finished.id, { status: 'done' })

    const result = completeProject(db, p.id, { remaining: { action: 'move', projectId: target.id } })
    expect(result.ok).toBe(true)
    expect(getProject(db, p.id)?.status).toBe('completed')
    // Open tasks moved with their whole family; statuses are unchanged.
    for (const t of [open, parent, openSub, doneSub]) {
      expect(getTask(db, t.id)?.projectId).toBe(target.id)
    }
    expect(statusOf(openSub.id)).toBe('todo')
    expect(statusOf(doneSub.id)).toBe('done')
    // Finished tasks stay with the completed project.
    expect(getTask(db, finished.id)?.projectId).toBe(p.id)
    expect(listTasks(db, { projectId: target.id })).toHaveLength(4)
  })

  it('moves an open subtask of a finished parent together with the parent', () => {
    const p = createProject(db, { name: 'Old' })
    const target = createProject(db, { name: 'New' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    const sub = createTask(db, { title: 'sub', parentId: parent.id })
    // An archived parent is never reopened by its subtasks (decision 21).
    updateTask(db, parent.id, { status: 'archived' })

    completeProject(db, p.id, { remaining: { action: 'move', projectId: target.id } })
    expect(getTask(db, sub.id)?.projectId).toBe(target.id)
    expect(getTask(db, parent.id)?.projectId).toBe(target.id)
  })

  it('moves the remaining tasks to no project', () => {
    const p = createProject(db, { name: 'Old' })
    const t = createTask(db, { title: 'open', projectId: p.id })
    completeProject(db, p.id, { remaining: { action: 'move', projectId: null } })
    expect(getTask(db, t.id)?.projectId).toBeNull()
    expect(listUnscheduled(db).map((x) => x.id)).toEqual([t.id])
  })

  it('refuses to move tasks into the same, a completed or a deleted project', () => {
    const p = createProject(db, { name: 'P' })
    createTask(db, { title: 'open', projectId: p.id })
    const completed = createProject(db, { name: 'Completed' })
    completeProject(db, completed.id)
    const deleted = createProject(db, { name: 'Deleted' })
    deleteProject(db, deleted.id)

    for (const projectId of [p.id, completed.id, deleted.id]) {
      expect(() => completeProject(db, p.id, { remaining: { action: 'move', projectId } })).toThrow()
    }
    // Nothing changed.
    expect(getProject(db, p.id)?.status).toBe('active')
    expect(listTasks(db, { projectId: p.id })).toHaveLength(1)
  })

  it('refuses to complete a completed or deleted project', () => {
    const p = createProject(db, { name: 'P' })
    completeProject(db, p.id)
    expect(() => completeProject(db, p.id)).toThrow(/already completed/)
    const d = createProject(db, { name: 'D' })
    deleteProject(db, d.id)
    expect(() => completeProject(db, d.id)).toThrow(/not found/)
  })

  it('hides tasks of a completed project from Today / Week / Unscheduled / Matrix', () => {
    const p = createProject(db, { name: 'P' })
    const dated = createTask(db, { title: 'dated', projectId: p.id, scheduledDate: '2026-12-02' })
    const undated = createTask(db, { title: 'undated', projectId: p.id })
    updateTask(db, dated.id, { status: 'done' })
    updateTask(db, undated.id, { status: 'done' })
    completeProject(db, p.id)

    expect(listScheduled(db, '2026-12-01', '2026-12-07')).toHaveLength(0)
    expect(listUnscheduled(db)).toHaveLength(0)
    expect(listMatrix(db)).toHaveLength(0)
    // The project page still shows them.
    expect(listTasks(db, { projectId: p.id })).toHaveLength(2)
  })

  it('does not accept new tasks in a completed project', () => {
    const p = createProject(db, { name: 'P' })
    completeProject(db, p.id)
    expect(() => createTask(db, { title: 't', projectId: p.id })).toThrow(/completed/)
    const t = createTask(db, { title: 't' })
    expect(() => updateTask(db, t.id, { projectId: p.id })).toThrow(/completed/)
  })

  it('reopens a completed project; archived tasks stay archived', () => {
    const p = createProject(db, { name: 'P' })
    const t = createTask(db, { title: 'open', projectId: p.id })
    completeProject(db, p.id, { remaining: { action: 'archive' } })

    const reopened = reopenProject(db, p.id)
    expect(reopened).toMatchObject({ status: 'active', completedAt: null })
    expect(statusOf(t.id)).toBe('archived')
    // Reopening an active project is a no-op.
    expect(reopenProject(db, p.id).status).toBe('active')
    // Tasks can be added again.
    expect(createTask(db, { title: 'new', projectId: p.id }).projectId).toBe(p.id)
  })
})

describe('delete project (design 7.4)', () => {
  it('deletes an empty project', () => {
    const p = createProject(db, { name: 'Empty' })
    expect(deleteProject(db, p.id)).toEqual({ ok: true })
    expect(getProject(db, p.id)?.deletedAt).not.toBeNull()
    expect(listProjects(db)).toHaveLength(0)
  })

  it('deletes a project whose tasks are all finished, keeping the data', () => {
    const p = createProject(db, { name: 'P' })
    const a = createTask(db, { title: 'a', projectId: p.id })
    const b = createTask(db, { title: 'b', projectId: p.id })
    updateTask(db, a.id, { status: 'done' })
    updateTask(db, b.id, { status: 'archived' })

    expect(deleteProject(db, p.id)).toEqual({ ok: true })
    expect(listTasks(db)).toHaveLength(0)
    // Soft delete: rows stay in the database.
    expect(statusOf(a.id)).toBe('done')
    expect(statusOf(b.id)).toBe('archived')
  })

  it('refuses while todo tasks remain, counting subtasks', () => {
    const p = createProject(db, { name: 'Busy' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    createTask(db, { title: 'sub', parentId: parent.id })
    createTask(db, { title: 'b', projectId: p.id })
    expect(deleteProject(db, p.id)).toEqual({ ok: false, openTaskCount: 3 })
    expect(listProjects(db)).toHaveLength(1)
  })

  it('archives the remaining tasks, then deletes', () => {
    const p = createProject(db, { name: 'P' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    const sub = createTask(db, { title: 'sub', parentId: parent.id })
    const done = createTask(db, { title: 'done', projectId: p.id })
    updateTask(db, done.id, { status: 'done' })

    expect(deleteProject(db, p.id, { remaining: 'archive' })).toEqual({ ok: true })
    expect(listProjects(db)).toHaveLength(0)
    expect([parent.id, sub.id].map(statusOf)).toEqual(['archived', 'archived'])
    expect(statusOf(done.id)).toBe('done')
    expect(listTasks(db)).toHaveLength(0)
  })

  it('completes the remaining tasks, then deletes', () => {
    const p = createProject(db, { name: 'P' })
    const parent = createTask(db, { title: 'parent', projectId: p.id })
    const sub = createTask(db, { title: 'sub', parentId: parent.id })
    const archived = createTask(db, { title: 'archived', projectId: p.id })
    updateTask(db, archived.id, { status: 'archived' })

    expect(deleteProject(db, p.id, { remaining: 'complete' })).toEqual({ ok: true })
    expect([parent.id, sub.id].map(statusOf)).toEqual(['done', 'done'])
    expect(getTask(db, sub.id)?.completedAt).not.toBeNull()
    expect(statusOf(archived.id)).toBe('archived')
    expect(listUnscheduled(db)).toHaveLength(0)
    expect(listMatrix(db)).toHaveLength(0)
  })

  it('deletes a completed project', () => {
    const p = createProject(db, { name: 'P' })
    completeProject(db, p.id)
    expect(deleteProject(db, p.id)).toEqual({ ok: true })
    expect(listProjects(db)).toHaveLength(0)
  })

  it('refuses to delete a project twice', () => {
    const p = createProject(db, { name: 'P' })
    deleteProject(db, p.id)
    expect(() => deleteProject(db, p.id)).toThrow(/not found/)
  })
})
