import { describe, expect, it } from 'vitest'
import { isOverdue, syncedParentStatus } from './tasks'

describe('isOverdue', () => {
  const base = { status: 'todo' as const, scheduledDate: '2026-12-01', isRecurring: false }
  const today = '2026-12-02'

  it('is true for open tasks dated before today', () => {
    expect(isOverdue(base, today)).toBe(true)
  })

  it('is false for today, future and undated tasks', () => {
    expect(isOverdue({ ...base, scheduledDate: today }, today)).toBe(false)
    expect(isOverdue({ ...base, scheduledDate: '2026-12-03' }, today)).toBe(false)
    expect(isOverdue({ ...base, scheduledDate: null }, today)).toBe(false)
  })

  it('is false for finished and recurring tasks', () => {
    expect(isOverdue({ ...base, status: 'done' }, today)).toBe(false)
    expect(isOverdue({ ...base, status: 'archived' }, today)).toBe(false)
    expect(isOverdue({ ...base, isRecurring: true }, today)).toBe(false)
  })
})

describe('syncedParentStatus', () => {
  const todo = { status: 'todo' as const, isRecurring: false }
  const done = { status: 'done' as const, isRecurring: false }

  it('completes the parent when all subtasks are finished and one is done', () => {
    expect(syncedParentStatus(todo, ['done', 'done'])).toBe('done')
    expect(syncedParentStatus(todo, ['done', 'archived'])).toBe('done')
  })

  it('does not complete the parent when only archived subtasks remain', () => {
    expect(syncedParentStatus(todo, ['archived', 'archived'])).toBeNull()
  })

  it('keeps the parent open while a subtask is open', () => {
    expect(syncedParentStatus(todo, ['done', 'todo'])).toBeNull()
  })

  it('reopens a done parent when a subtask is open (added or reopened)', () => {
    expect(syncedParentStatus(done, ['done', 'todo'])).toBe('todo')
  })

  it('leaves parents without subtasks, archived parents and recurring parents alone', () => {
    expect(syncedParentStatus(todo, [])).toBeNull()
    expect(syncedParentStatus(done, [])).toBeNull()
    expect(syncedParentStatus({ status: 'archived', isRecurring: false }, ['todo'])).toBeNull()
    expect(syncedParentStatus({ status: 'todo', isRecurring: true }, ['done'])).toBeNull()
  })
})
