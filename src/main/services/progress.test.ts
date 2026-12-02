import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { projects } from '../db/schema'
import { memoryDb } from '../test/db'
import {
  addProgressLog,
  deleteProgressLog,
  listProgressLogs,
  setCheckIn,
  updateProgressLog
} from './progress'
import { createProject } from './projects'
import { createTask, deleteTask, getTask, listRecurring, updateTask } from './tasks'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

const daily = { type: 'daily' as const, start: '2026-11-01' }

describe('progress records', () => {
  it('adds records and keeps the task total up to date', () => {
    const task = createTask(db, { title: 'Read book', hasProgress: true, progressUnit: 'pages', progressTarget: 300 })
    expect(task).toMatchObject({ hasProgress: true, progressUnit: 'pages', progressTarget: 300, progressTotal: 0 })

    addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 20, note: '  ch. 1 ' })
    const { log, task: after } = addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 15 })
    expect(log).toMatchObject({ taskId: task.id, date: '2026-12-01', amount: 15, note: null })
    expect(after.progressTotal).toBe(35)
    expect(getTask(db, task.id)!.progressTotal).toBe(35)

    // Several records per day are allowed; listed newest day / record first.
    addProgressLog(db, { taskId: task.id, date: '2026-11-28', amount: 5 })
    expect(listProgressLogs(db, task.id).map((l) => [l.date, l.amount, l.note])).toEqual([
      ['2026-12-01', 15, null],
      ['2026-12-01', 20, 'ch. 1'],
      ['2026-11-28', 5, null]
    ])
  })

  it('validates date, amount and that the task tracks progress', () => {
    const plain = createTask(db, { title: 'Plain' })
    expect(() => addProgressLog(db, { taskId: plain.id, date: '2026-12-01', amount: 3 })).toThrow(/progress/)
    expect(() => addProgressLog(db, { taskId: plain.id, date: '2026-12-01' })).toThrow(/progress/)

    const task = createTask(db, { title: 'P', hasProgress: true })
    expect(() => addProgressLog(db, { taskId: task.id, date: '2026-12-1', amount: 1 })).toThrow(/date/)
    expect(() => addProgressLog(db, { taskId: task.id, date: '', amount: 1 })).toThrow(/Date/)
    expect(() => addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 0 })).toThrow(/positive/)
    expect(() => addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: -2 })).toThrow(/positive/)
    expect(() => addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: Number.NaN })).toThrow(
      /positive/
    )
    expect(() => addProgressLog(db, { taskId: 'nope', date: '2026-12-01' })).toThrow(/not found/)
    // Amount-less record on a progress task = check-in only.
    expect(addProgressLog(db, { taskId: task.id, date: '2026-12-01' }).log.amount).toBeNull()

    // Recurring tasks without progress accept check-ins but not amounts.
    const habit = createTask(db, { title: 'Habit', recurrenceRule: daily })
    expect(addProgressLog(db, { taskId: habit.id, date: '2026-12-01' }).log.amount).toBeNull()
    expect(() => addProgressLog(db, { taskId: habit.id, date: '2026-12-01', amount: 1 })).toThrow(/progress/)
  })

  it('edits and deletes records', () => {
    const task = createTask(db, { title: 'P', hasProgress: true })
    const { log } = addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 10 })
    const edited = updateProgressLog(db, log.id, { date: '2026-11-30', amount: 12, note: 'fixed' })
    expect(edited.log).toMatchObject({ date: '2026-11-30', amount: 12, note: 'fixed' })
    expect(edited.task.progressTotal).toBe(12)
    expect(updateProgressLog(db, log.id, { amount: null, note: '' }).log).toMatchObject({ amount: null, note: null })
    expect(() => updateProgressLog(db, log.id, { amount: -1 })).toThrow(/positive/)
    expect(() => updateProgressLog(db, 'nope', {})).toThrow(/not found/)

    deleteProgressLog(db, log.id)
    expect(listProgressLogs(db, task.id)).toEqual([])
    expect(getTask(db, task.id)!.progressTotal).toBe(0)
  })

  it('reports reaching the target once, without completing the task (design 6)', () => {
    const task = createTask(db, { title: 'P', hasProgress: true, progressTarget: 100 })
    expect(addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 60 }).reachedTarget).toBe(false)
    const crossing = addProgressLog(db, { taskId: task.id, date: '2026-12-02', amount: 50 })
    expect(crossing.reachedTarget).toBe(true)
    expect(crossing.task.status).toBe('todo')
    // Already above the target: no new prompt.
    expect(addProgressLog(db, { taskId: task.id, date: '2026-12-02', amount: 5 }).reachedTarget).toBe(false)

    // An edit that crosses the target counts too.
    const other = createTask(db, { title: 'Q', hasProgress: true, progressTarget: 10 })
    const { log } = addProgressLog(db, { taskId: other.id, date: '2026-12-01', amount: 5 })
    expect(updateProgressLog(db, log.id, { amount: 10 }).reachedTarget).toBe(true)

    // Finished tasks and tasks without a target never prompt.
    const done = createTask(db, { title: 'R', hasProgress: true, progressTarget: 1 })
    updateTask(db, done.id, { status: 'done' })
    expect(addProgressLog(db, { taskId: done.id, date: '2026-12-01', amount: 5 }).reachedTarget).toBe(false)
    const noTarget = createTask(db, { title: 'S', hasProgress: true })
    expect(addProgressLog(db, { taskId: noTarget.id, date: '2026-12-01', amount: 5 }).reachedTarget).toBe(false)
  })

  it('deleting a task deletes its records (design 7.5)', () => {
    const task = createTask(db, { title: 'P', hasProgress: true })
    addProgressLog(db, { taskId: task.id, date: '2026-12-01', amount: 1 })
    deleteTask(db, task.id)
    expect(listProgressLogs(db, task.id)).toEqual([])
  })
})

describe('setCheckIn (design 5)', () => {
  it('checking adds one amount-less record; checking again is a no-op', () => {
    const habit = createTask(db, { title: 'Stretch', recurrenceRule: daily })
    setCheckIn(db, habit.id, '2026-12-02', true)
    setCheckIn(db, habit.id, '2026-12-02', true)
    expect(listProgressLogs(db, habit.id).map((l) => [l.date, l.amount])).toEqual([['2026-12-02', null]])
  })

  it("un-checking removes the day's check-ins but keeps amounts and other days", () => {
    const habit = createTask(db, { title: 'Run', recurrenceRule: daily, hasProgress: true })
    setCheckIn(db, habit.id, '2026-12-01', true)
    setCheckIn(db, habit.id, '2026-12-02', true)
    addProgressLog(db, { taskId: habit.id, date: '2026-12-02', amount: 5 })
    setCheckIn(db, habit.id, '2026-12-02', false)
    expect(listProgressLogs(db, habit.id).map((l) => [l.date, l.amount])).toEqual([
      ['2026-12-02', 5],
      ['2026-12-01', null]
    ])
  })

  it('validates', () => {
    const plain = createTask(db, { title: 'Plain' })
    expect(() => setCheckIn(db, plain.id, '2026-12-02', true)).toThrow(/recurring/)
    expect(() => setCheckIn(db, plain.id, 'today', true)).toThrow(/date/)
  })
})

describe('listRecurring (design 4.2 / 4.3)', () => {
  const week = ['2026-11-30', '2026-12-06'] as const // Mon..Sun

  it('expands open recurring tasks onto their rule days, with day records', () => {
    const gym = createTask(db, {
      title: 'Gym',
      recurrenceRule: { type: 'weekly', weekdays: [1, 3, 5], start: '2026-11-01' }
    })
    const read = createTask(db, {
      title: 'Read',
      recurrenceRule: { type: 'interval', every: 2, start: '2026-12-01', end: '2026-12-05' },
      hasProgress: true,
      progressUnit: 'pages'
    })
    createTask(db, { title: 'Normal', scheduledDate: '2026-12-02' })
    setCheckIn(db, gym.id, '2026-11-30', true)
    addProgressLog(db, { taskId: read.id, date: '2026-12-03', amount: 10 })
    addProgressLog(db, { taskId: read.id, date: '2026-12-03', amount: 5 })

    const items = listRecurring(db, ...week)
    expect(items.map((i) => [i.date, i.task.title, i.logCount, i.amount])).toEqual([
      ['2026-11-30', 'Gym', 1, null],
      ['2026-12-01', 'Read', 0, null],
      ['2026-12-02', 'Gym', 0, null],
      ['2026-12-03', 'Read', 2, 15],
      ['2026-12-04', 'Gym', 0, null],
      ['2026-12-05', 'Read', 0, null]
    ])
    expect(listRecurring(db, '2026-12-02', '2026-12-02').map((i) => i.task.title)).toEqual(['Gym'])
  })

  it('orders tasks of one day by creation', () => {
    createTask(db, { title: 'First', recurrenceRule: daily })
    createTask(db, { title: 'Second', recurrenceRule: daily })
    expect(listRecurring(db, '2026-12-02', '2026-12-02').map((i) => i.task.title)).toEqual(['First', 'Second'])
  })

  it('shows any day with a record, even off-rule', () => {
    const t = createTask(db, { title: 'Mon', recurrenceRule: { type: 'weekly', weekdays: [1], start: '2026-11-01' } })
    setCheckIn(db, t.id, '2026-12-02', true) // a Wednesday
    expect(listRecurring(db, ...week).map((i) => [i.date, i.logCount])).toEqual([
      ['2026-11-30', 0],
      ['2026-12-02', 1]
    ])
  })

  it('a done recurring task only appears where it has records; archived never', () => {
    const t = createTask(db, { title: 'Course', recurrenceRule: daily })
    setCheckIn(db, t.id, '2026-12-01', true)
    updateTask(db, t.id, { status: 'done' })
    expect(listRecurring(db, ...week).map((i) => i.date)).toEqual(['2026-12-01'])
    updateTask(db, t.id, { status: 'archived' })
    expect(listRecurring(db, ...week)).toEqual([])
  })

  it('hides tasks of completed or deleted projects', () => {
    const p = createProject(db, { name: 'P' })
    const q = createProject(db, { name: 'Q' })
    createTask(db, { title: 'In P', projectId: p.id, recurrenceRule: daily })
    createTask(db, { title: 'In Q', projectId: q.id, recurrenceRule: daily })
    createTask(db, { title: 'No project', recurrenceRule: daily })
    db.update(projects).set({ status: 'completed' }).where(eq(projects.id, p.id)).run()
    db.update(projects).set({ deletedAt: '2026-12-01T00:00:00Z' }).where(eq(projects.id, q.id)).run()
    expect(listRecurring(db, '2026-12-02', '2026-12-02').map((i) => i.task.title)).toEqual(['No project'])
  })

  it('validates the range', () => {
    expect(listRecurring(db, '2026-12-06', '2026-11-30')).toEqual([])
    expect(() => listRecurring(db, 'x', '2026-12-01')).toThrow(/date/)
    expect(() => listRecurring(db, '2026-01-01', '2027-06-01')).toThrow(/too long/)
  })
})
