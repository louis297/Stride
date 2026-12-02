import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { memoryDb } from '../test/db'
import { createProject, deleteProject, listProjects, updateProject } from './projects'
import { createTask, listTasks, updateTask } from './tasks'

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

  it('refuses to delete a project with open tasks', () => {
    const p = createProject(db, { name: 'Busy' })
    createTask(db, { title: 'a', projectId: p.id })
    createTask(db, { title: 'b', projectId: p.id })
    expect(deleteProject(db, p.id)).toEqual({ ok: false, openTaskCount: 2 })
    expect(listProjects(db)).toHaveLength(1)
  })

  it('cannot assign tasks to a deleted project', () => {
    const p = createProject(db, { name: 'Gone' })
    deleteProject(db, p.id)
    expect(() => createTask(db, { title: 't', projectId: p.id })).toThrow(/not found/)
  })
})
