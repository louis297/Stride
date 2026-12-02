import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { memoryDb } from '../test/db'
import { createTag, deleteTag, listTags, updateTag } from './tags'
import { createTask, getTask } from './tasks'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

describe('tags', () => {
  it('lists tags alphabetically, case-insensitive', () => {
    createTag(db, { name: 'work' })
    createTag(db, { name: 'Admin' })
    createTag(db, { name: 'home' })
    expect(listTags(db).map((t) => t.name)).toEqual(['Admin', 'home', 'work'])
  })

  it('enforces unique names (case-insensitive)', () => {
    const t = createTag(db, { name: 'Reading' })
    expect(() => createTag(db, { name: 'reading' })).toThrow(/already exists/)
    const other = createTag(db, { name: 'Writing' })
    expect(() => updateTag(db, other.id, { name: 'READING' })).toThrow(/already exists/)
    // Renaming a tag to its own name (different case) is fine.
    expect(updateTag(db, t.id, { name: 'reading' }).name).toBe('reading')
  })

  it('removes task associations when a tag is deleted', () => {
    const tag = createTag(db, { name: 'temp' })
    const task = createTask(db, { title: 'x', tagIds: [tag.id] })
    expect(getTask(db, task.id)?.tagIds).toEqual([tag.id])
    deleteTag(db, tag.id)
    expect(getTask(db, task.id)?.tagIds).toEqual([])
  })
})
