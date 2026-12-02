import { and, desc, eq, isNull } from 'drizzle-orm'
import { crossesTarget } from '@shared/progress'
import type {
  AddProgressInput,
  ProgressLog,
  ProgressWriteResult,
  Task,
  UpdateProgressInput
} from '@shared/types'
import type { Db } from '../db/client'
import { progressLogs } from '../db/schema'
import { getTask } from './tasks'
import { assertDate, newId, nowIso } from './util'

// Progress records (design 3.4, 5, 6). Deleting a task deletes its records (FK cascade).

function requireTask(db: Db, id: string): Task {
  const task = getTask(db, id)
  if (!task) throw new Error(`Task not found: ${id}`)
  return task
}

function requireLog(db: Db, id: string): ProgressLog {
  const log = db.select().from(progressLogs).where(eq(progressLogs.id, id)).get()
  if (!log) throw new Error(`Progress record not found: ${id}`)
  return log
}

function requireDate(value: string | undefined): string {
  if (!value) throw new Error('Date is required')
  assertDate(value, 'date')
  return value
}

function cleanNote(note: string | null | undefined): string | null {
  const text = (note ?? '').trim()
  return text ? text : null
}

/**
 * Amounts need progress tracking; amount-less records (check-ins) are for
 * recurring tasks or progress tasks. Amounts must be positive.
 */
function cleanAmount(task: Task, amount: number | null | undefined): number | null {
  if (amount == null) {
    if (!task.hasProgress && !task.isRecurring) {
      throw new Error('Turn on progress tracking or make the task recurring to record it')
    }
    return null
  }
  if (!task.hasProgress) throw new Error('Turn on progress tracking to record amounts')
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive number')
  }
  return amount
}

/** Write result; `reachedTarget` compares the task's total before and after. */
function result(db: Db, before: Task, logId: string): ProgressWriteResult {
  const task = requireTask(db, before.id)
  return {
    log: requireLog(db, logId),
    task,
    reachedTarget:
      task.status === 'todo' &&
      task.hasProgress &&
      crossesTarget(before.progressTotal, task.progressTotal, task.progressTarget)
  }
}

/** Records of a task, newest day first (then newest record first). */
export function listProgressLogs(db: Db, taskId: string): ProgressLog[] {
  return db
    .select()
    .from(progressLogs)
    .where(eq(progressLogs.taskId, taskId))
    .orderBy(desc(progressLogs.date), desc(progressLogs.createdAt), desc(progressLogs.id))
    .all()
}

export function addProgressLog(db: Db, input: AddProgressInput): ProgressWriteResult {
  return db.transaction((tx) => {
    const task = requireTask(tx, input.taskId)
    const id = newId()
    tx.insert(progressLogs)
      .values({
        id,
        taskId: task.id,
        date: requireDate(input.date),
        amount: cleanAmount(task, input.amount),
        note: cleanNote(input.note),
        createdAt: nowIso()
      })
      .run()
    return result(tx, task, id)
  })
}

export function updateProgressLog(db: Db, id: string, patch: UpdateProgressInput): ProgressWriteResult {
  return db.transaction((tx) => {
    const log = requireLog(tx, id)
    const task = requireTask(tx, log.taskId)
    const values: Partial<typeof progressLogs.$inferInsert> = {}
    if (patch.date !== undefined) values.date = requireDate(patch.date)
    if (patch.amount !== undefined) values.amount = cleanAmount(task, patch.amount)
    if (patch.note !== undefined) values.note = cleanNote(patch.note)
    if (Object.keys(values).length > 0) {
      tx.update(progressLogs).set(values).where(eq(progressLogs.id, id)).run()
    }
    return result(tx, task, id)
  })
}

export function deleteProgressLog(db: Db, id: string): void {
  db.delete(progressLogs).where(eq(progressLogs.id, id)).run()
}

/**
 * Daily check-in (design 5): checking adds one amount-less record for `date`
 * unless the day already has a record; un-checking deletes the day's
 * amount-less records (records with amounts are left alone).
 */
export function setCheckIn(db: Db, taskId: string, date: string, done: boolean): void {
  requireDate(date)
  db.transaction((tx) => {
    const task = requireTask(tx, taskId)
    const sameDay = and(eq(progressLogs.taskId, taskId), eq(progressLogs.date, date))
    if (!done) {
      tx.delete(progressLogs).where(and(sameDay, isNull(progressLogs.amount))).run()
      return
    }
    const existing = tx.select({ id: progressLogs.id }).from(progressLogs).where(sameDay).get()
    if (existing) return
    tx.insert(progressLogs)
      .values({ id: newId(), taskId, date, amount: cleanAmount(task, null), note: null, createdAt: nowIso() })
      .run()
  })
}
