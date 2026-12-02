import { and, asc, between, eq, inArray, isNull, lt, max, ne, or, sql, type SQL } from 'drizzle-orm'
import type {
  CreateSequenceInput,
  CreateTaskInput,
  MoveTaskInput,
  RecurrenceRule,
  RecurringItem,
  Task,
  TaskFilter,
  UpdateTaskInput
} from '@shared/types'
import { daysBetween } from '@shared/dates'
import { applySubsetOrder } from '@shared/ordering'
import { normalizeRule, occurrencesBetween } from '@shared/recurrence'
import { sequenceDates, sequenceTitles } from '@shared/sequence'
import { syncedParentStatus } from '@shared/tasks'
import type { Db } from '../db/client'
import { progressLogs, projects, tags, taskTags, tasks } from '../db/schema'
import { assertProjectAssignable } from './projects'
import { assertDate, newId, nowIso, requireName } from './util'

type TaskRow = typeof tasks.$inferSelect

// ---------------------------------------------------------------------------
// Reads

function loadTagIds(db: Db, taskIds: string[]): Map<string, string[]> {
  const result = new Map<string, string[]>()
  if (taskIds.length === 0) return result
  const rows = db
    .select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
    .from(taskTags)
    .where(inArray(taskTags.taskId, taskIds))
    .all()
  for (const { taskId, tagId } of rows) {
    const list = result.get(taskId)
    if (list) list.push(tagId)
    else result.set(taskId, [tagId])
  }
  return result
}

function loadParentTitles(db: Db, parentIds: string[]): Map<string, string> {
  if (parentIds.length === 0) return new Map()
  const rows = db
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(inArray(tasks.id, [...new Set(parentIds)]))
    .all()
  return new Map(rows.map((r) => [r.id, r.title]))
}

function loadSubtaskCounts(db: Db, taskIds: string[]): Map<string, { total: number; open: number }> {
  if (taskIds.length === 0) return new Map()
  const rows = db
    .select({
      parentId: tasks.parentId,
      total: sql<number>`count(*)`,
      open: sql<number>`sum(case when ${tasks.status} = 'todo' then 1 else 0 end)`
    })
    .from(tasks)
    .where(inArray(tasks.parentId, taskIds))
    .groupBy(tasks.parentId)
    .all()
  return new Map(rows.map((r) => [r.parentId!, { total: r.total, open: r.open }]))
}

function loadProgressTotals(db: Db, taskIds: string[]): Map<string, number> {
  if (taskIds.length === 0) return new Map()
  const rows = db
    .select({ taskId: progressLogs.taskId, total: sql<number | null>`sum(${progressLogs.amount})` })
    .from(progressLogs)
    .where(inArray(progressLogs.taskId, taskIds))
    .groupBy(progressLogs.taskId)
    .all()
  return new Map(rows.map((r) => [r.taskId, r.total ?? 0]))
}

/** Add tag ids, parent title, subtask counts and progress totals to task rows. */
function hydrate(db: Db, rows: TaskRow[]): Task[] {
  const ids = rows.map((r) => r.id)
  const tagMap = loadTagIds(db, ids)
  const progress = loadProgressTotals(db, ids)
  const parentTitles = loadParentTitles(
    db,
    rows.flatMap((r) => (r.parentId ? [r.parentId] : []))
  )
  // Only top-level tasks can have subtasks.
  const counts = loadSubtaskCounts(
    db,
    rows.filter((r) => !r.parentId).map((r) => r.id)
  )
  return rows.map((r) => ({
    ...r,
    tagIds: tagMap.get(r.id) ?? [],
    parentTitle: r.parentId ? (parentTitles.get(r.parentId) ?? null) : null,
    subtaskCount: counts.get(r.id)?.total ?? 0,
    openSubtaskCount: counts.get(r.id)?.open ?? 0,
    progressTotal: progress.get(r.id) ?? 0
  }))
}

/** Tasks without a project, or whose project is not deleted. */
const projectNotDeleted: SQL = or(isNull(tasks.projectId), isNull(projects.deletedAt))!

/** Tasks without a project, or whose project is active (not completed, not deleted). */
const projectActive: SQL = or(
  isNull(tasks.projectId),
  and(eq(projects.status, 'active'), isNull(projects.deletedAt))
)!

// Tie-breakers keep the order total, so the list a client sees matches the
// slots `applySubsetOrder` works with even if stored orders collide.
const dayOrdering = [asc(tasks.dayOrder), asc(tasks.createdAt), asc(tasks.id)]
const backlogOrdering = [asc(tasks.backlogOrder), asc(tasks.createdAt), asc(tasks.id)]

function selectTasks(db: Db, where: SQL | undefined, orderBy: SQL[]): TaskRow[] {
  return db
    .select({ task: tasks })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .where(where)
    .orderBy(...orderBy)
    .all()
    .map((r) => r.task)
}

export function getTask(db: Db, id: string): Task | null {
  const row = db.select().from(tasks).where(eq(tasks.id, id)).get()
  return row ? hydrate(db, [row])[0] : null
}

function requireTask(db: Db, id: string): Task {
  const task = getTask(db, id)
  if (!task) throw new Error(`Task not found: ${id}`)
  return task
}

/** Tasks for project / tag pages. Tasks of deleted projects are never returned. */
export function listTasks(db: Db, filter: TaskFilter = {}): Task[] {
  const conditions: SQL[] = [projectNotDeleted]
  if (filter.projectId) conditions.push(eq(tasks.projectId, filter.projectId))
  if (filter.tagId) {
    conditions.push(
      inArray(
        tasks.id,
        db.select({ id: taskTags.taskId }).from(taskTags).where(eq(taskTags.tagId, filter.tagId))
      )
    )
  }
  const rows = selectTasks(db, and(...conditions), [
    asc(tasks.scheduledDate),
    asc(tasks.dayOrder),
    asc(tasks.backlogOrder),
    asc(tasks.createdAt)
  ])
  return hydrate(db, rows)
}

/**
 * Unscheduled view (design 4.4): open, non-recurring tasks without a date,
 * excluding tasks of completed or deleted projects. Ordered by `backlog_order`.
 */
export function listUnscheduled(db: Db): Task[] {
  const rows = selectTasks(
    db,
    and(
      eq(tasks.status, 'todo'),
      isNull(tasks.scheduledDate),
      eq(tasks.isRecurring, false),
      projectActive
    ),
    backlogOrdering
  )
  return hydrate(db, rows)
}

/** Tasks shown on a day in Today / Week. Recurring tasks are placed by rule (M4). */
const placedOnDay: SQL = and(eq(tasks.isRecurring, false), projectActive)!

/**
 * Tasks dated `from`..`to` (inclusive) for the Today and Week views: open and
 * done tasks (archived ones are hidden), including subtasks. Ordered by date,
 * then by `day_order`.
 */
export function listScheduled(db: Db, from: string, to: string): Task[] {
  assertDate(from, 'date')
  assertDate(to, 'date')
  const rows = selectTasks(
    db,
    and(between(tasks.scheduledDate, from, to), ne(tasks.status, 'archived'), placedOnDay),
    [asc(tasks.scheduledDate), ...dayOrdering]
  )
  return hydrate(db, rows)
}

/** Overdue tasks (design 4.2): open, non-recurring, dated before `today`. Oldest first. */
export function listOverdue(db: Db, today: string): Task[] {
  assertDate(today, 'date')
  const rows = selectTasks(
    db,
    and(lt(tasks.scheduledDate, today), eq(tasks.status, 'todo'), placedOnDay),
    [asc(tasks.scheduledDate), ...dayOrdering]
  )
  return hydrate(db, rows)
}

/**
 * Matrix view (design 4.5): open tasks, including subtasks and recurring
 * tasks, without a project or in an active one. Quadrants have no manual
 * order: dated tasks come first by date (day order within a day), then the
 * rest in backlog order.
 */
export function listMatrix(db: Db): Task[] {
  const rows = selectTasks(db, and(eq(tasks.status, 'todo'), projectActive), [
    sql`${tasks.scheduledDate} is null`,
    asc(tasks.scheduledDate),
    asc(tasks.dayOrder),
    ...backlogOrdering
  ])
  return hydrate(db, rows)
}

/** Subtasks of a task in creation order (sequence numbering order). */
export function listSubtasks(db: Db, parentId: string): Task[] {
  const rows = selectTasks(db, and(eq(tasks.parentId, parentId), projectNotDeleted), [
    asc(tasks.createdAt),
    asc(tasks.backlogOrder),
    asc(tasks.id)
  ])
  return hydrate(db, rows)
}

/** Longest range `listRecurring` accepts (rules are expanded day by day). */
const MAX_RECURRING_RANGE_DAYS = 366

/**
 * Recurring tasks per day (design 4.2, 4.3) for `from`..`to`, ordered by date,
 * then by creation. An open recurring task appears on every day its rule
 * produces; a finished (done) one only where it has records, so its history
 * stays visible without cluttering future days. A day with records always
 * shows the task, even if the rule has since changed. Archived recurring tasks
 * and tasks of completed / deleted projects are never listed.
 */
export function listRecurring(db: Db, from: string, to: string): RecurringItem[] {
  assertDate(from, 'date')
  assertDate(to, 'date')
  if (to < from) return []
  if (daysBetween(from, to) >= MAX_RECURRING_RANGE_DAYS) throw new Error('Date range is too long')

  const rows = selectTasks(
    db,
    and(eq(tasks.isRecurring, true), ne(tasks.status, 'archived'), projectActive),
    [asc(tasks.createdAt), asc(tasks.id)]
  )
  if (rows.length === 0) return []
  const recurring = hydrate(db, rows)

  const dayLogs = db
    .select({
      taskId: progressLogs.taskId,
      date: progressLogs.date,
      count: sql<number>`count(*)`,
      amount: sql<number | null>`sum(${progressLogs.amount})`
    })
    .from(progressLogs)
    .where(
      and(
        inArray(
          progressLogs.taskId,
          recurring.map((t) => t.id)
        ),
        between(progressLogs.date, from, to)
      )
    )
    .groupBy(progressLogs.taskId, progressLogs.date)
    .all()
  const logsByKey = new Map(dayLogs.map((l) => [`${l.taskId}|${l.date}`, l]))

  const items: RecurringItem[] = []
  for (const task of recurring) {
    const dates = new Set(
      task.status === 'todo' && task.recurrenceRule ? occurrencesBetween(task.recurrenceRule, from, to) : []
    )
    for (const l of dayLogs) if (l.taskId === task.id) dates.add(l.date)
    for (const date of dates) {
      const day = logsByKey.get(`${task.id}|${date}`)
      items.push({ date, task, logCount: day?.count ?? 0, amount: day?.amount ?? null })
    }
  }
  // Stable sort keeps the per-day creation order of `recurring`.
  return items.sort((a, b) => a.date.localeCompare(b.date))
}

// ---------------------------------------------------------------------------
// Writes

function nextBacklogOrder(db: Db): number {
  const row = db.select({ m: max(tasks.backlogOrder) }).from(tasks).get()
  return (row?.m ?? 0) + 1
}

function nextDayOrder(db: Db, date: string): number {
  const row = db
    .select({ m: max(tasks.dayOrder) })
    .from(tasks)
    .where(eq(tasks.scheduledDate, date))
    .get()
  return (row?.m ?? 0) + 1
}

/** Progress settings (design 6): trimmed unit, positive target. */
function progressUnit(value: string | null | undefined): string | null {
  const unit = (value ?? '').trim()
  return unit ? unit : null
}

function progressTarget(value: number | null | undefined): number | null {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('Progress target must be a positive number')
  }
  return value
}

function recurrenceRule(value: RecurrenceRule, isSubtask: boolean): RecurrenceRule {
  // Design 3.3: a subtask cannot be recurring.
  if (isSubtask) throw new Error('Subtasks cannot be recurring')
  return normalizeRule(value)
}

function assertTagsExist(db: Db, tagIds: string[]): void {
  if (tagIds.length === 0) return
  const found = db.select({ id: tags.id }).from(tags).where(inArray(tags.id, tagIds)).all()
  if (found.length !== new Set(tagIds).size) throw new Error('One or more tags do not exist')
}

function replaceTags(db: Db, taskId: string, tagIds: string[]): void {
  const unique = [...new Set(tagIds)]
  assertTagsExist(db, unique)
  db.delete(taskTags).where(eq(taskTags.taskId, taskId)).run()
  if (unique.length > 0) {
    db.insert(taskTags)
      .values(unique.map((tagId) => ({ taskId, tagId })))
      .run()
  }
}

export function createTask(db: Db, input: CreateTaskInput): Task {
  const title = requireName(input.title, 'Task title')
  assertDate(input.scheduledDate, 'scheduled date')
  let projectId = input.projectId ?? null
  const parentId = input.parentId ?? null
  if (parentId) {
    const parent = requireTask(db, parentId)
    if (parent.parentId) throw new Error('Subtasks cannot have subtasks of their own')
    // A subtask's project always follows its parent (design 3.3).
    projectId = parent.projectId
  } else if (projectId) {
    assertProjectAssignable(db, projectId)
  }
  const rule = input.recurrenceRule ? recurrenceRule(input.recurrenceRule, parentId != null) : null
  if (rule && input.scheduledDate) throw new Error('Recurring tasks follow their rule and have no date')

  return db.transaction((tx) => {
    const now = nowIso()
    const id = newId()
    const scheduledDate = input.scheduledDate ?? null
    tx.insert(tasks)
      .values({
        id,
        title,
        notes: input.notes ?? null,
        projectId,
        parentId,
        scheduledDate,
        dayOrder: scheduledDate ? nextDayOrder(tx, scheduledDate) : 0,
        backlogOrder: nextBacklogOrder(tx),
        urgent: input.urgent ?? false,
        important: input.important ?? false,
        isRecurring: rule != null,
        recurrenceRule: rule,
        hasProgress: input.hasProgress ?? false,
        progressUnit: progressUnit(input.progressUnit),
        progressTarget: progressTarget(input.progressTarget),
        createdAt: now,
        updatedAt: now
      })
      .run()
    if (input.tagIds?.length) replaceTags(tx, id, input.tagIds)
    // Adding a subtask to a done parent reopens it (design 7.1).
    if (parentId) syncParentStatus(tx, parentId)
    return requireTask(tx, id)
  })
}

/** Apply the parent/child rule (design 7.1) after a subtask of `parentId` changed. */
function syncParentStatus(tx: Db, parentId: string): void {
  const parent = tx
    .select({ status: tasks.status, isRecurring: tasks.isRecurring })
    .from(tasks)
    .where(eq(tasks.id, parentId))
    .get()
  if (!parent) return
  const subtaskStatuses = tx
    .select({ status: tasks.status })
    .from(tasks)
    .where(eq(tasks.parentId, parentId))
    .all()
    .map((r) => r.status)
  const next = syncedParentStatus(parent, subtaskStatuses)
  if (!next) return
  const now = nowIso()
  tx.update(tasks)
    .set({ status: next, completedAt: next === 'done' ? now : null, updatedAt: now })
    .where(eq(tasks.id, parentId))
    .run()
}

export function updateTask(db: Db, id: string, patch: UpdateTaskInput): Task {
  return db.transaction((tx) => {
    const current = requireTask(tx, id)
    const values: Partial<typeof tasks.$inferInsert> = { updatedAt: nowIso() }

    if (patch.title !== undefined) values.title = requireName(patch.title, 'Task title')
    if (patch.notes !== undefined) values.notes = patch.notes
    if (patch.urgent !== undefined) values.urgent = patch.urgent
    if (patch.important !== undefined) values.important = patch.important
    if (patch.hasProgress !== undefined) values.hasProgress = patch.hasProgress
    if (patch.progressUnit !== undefined) values.progressUnit = progressUnit(patch.progressUnit)
    if (patch.progressTarget !== undefined) values.progressTarget = progressTarget(patch.progressTarget)

    // Recurrence (design 5): a recurring task has no date; turning it off
    // makes it a normal task that lands at the end of Unscheduled.
    let isRecurring = current.isRecurring
    if (patch.recurrenceRule !== undefined) {
      if (patch.recurrenceRule) {
        values.recurrenceRule = recurrenceRule(patch.recurrenceRule, current.parentId != null)
        values.isRecurring = isRecurring = true
        values.scheduledDate = null
      } else if (current.isRecurring) {
        values.recurrenceRule = null
        values.isRecurring = isRecurring = false
        values.backlogOrder = nextBacklogOrder(tx)
      }
    }
    if (isRecurring && patch.scheduledDate) {
      throw new Error('Recurring tasks follow their rule and have no date')
    }

    const statusChanged = patch.status !== undefined && patch.status !== current.status
    if (statusChanged) {
      values.status = patch.status
      values.completedAt = patch.status === 'todo' ? null : values.updatedAt
      if (patch.status === 'done' && current.openSubtaskCount > 0) {
        // Completing a parent with open subtasks needs explicit consent (design 7.1).
        if (!patch.completeSubtasks) {
          throw new Error(`This task has ${current.openSubtaskCount} open subtask(s)`)
        }
        tx.update(tasks)
          .set({ status: 'done', completedAt: values.updatedAt, updatedAt: values.updatedAt })
          .where(and(eq(tasks.parentId, id), eq(tasks.status, 'todo')))
          .run()
      }
    }

    if (!isRecurring && patch.scheduledDate !== undefined && patch.scheduledDate !== current.scheduledDate) {
      assertDate(patch.scheduledDate, 'scheduled date')
      values.scheduledDate = patch.scheduledDate
      // Moved tasks go to the end of their new day / of the backlog.
      if (patch.scheduledDate) values.dayOrder = nextDayOrder(tx, patch.scheduledDate)
      else values.backlogOrder = nextBacklogOrder(tx)
    }

    if (patch.projectId !== undefined && patch.projectId !== current.projectId) {
      if (current.parentId) throw new Error("A subtask's project follows its parent task")
      if (patch.projectId) assertProjectAssignable(tx, patch.projectId)
      values.projectId = patch.projectId
      // Subtasks always follow their parent's project (design 3.3).
      tx.update(tasks)
        .set({ projectId: patch.projectId, updatedAt: values.updatedAt })
        .where(eq(tasks.parentId, id))
        .run()
    }

    tx.update(tasks).set(values).where(eq(tasks.id, id)).run()
    if (patch.tagIds !== undefined) replaceTags(tx, id, patch.tagIds)
    if (statusChanged && current.parentId) syncParentStatus(tx, current.parentId)
    return requireTask(tx, id)
  })
}

/**
 * Delete a task; subtasks, tag links and progress logs go with it (FK cascade).
 * Deleting a subtask re-applies the parent rule: if the remaining subtasks are
 * all finished, the parent is completed.
 */
export function deleteTask(db: Db, id: string): void {
  db.transaction((tx) => {
    const row = tx.select({ parentId: tasks.parentId }).from(tasks).where(eq(tasks.id, id)).get()
    tx.delete(tasks).where(eq(tasks.id, id)).run()
    if (row?.parentId) syncParentStatus(tx, row.parentId)
  })
}

/**
 * Sequence tasks (design 7.2): ordinary tasks named from a template, created in
 * numbering order (so they sort that way in Unscheduled and under a parent).
 * Optionally scheduled with `sequenceDates`.
 */
export function createSequence(db: Db, input: CreateSequenceInput): Task[] {
  const titles = sequenceTitles({
    name: input.name,
    count: input.count,
    startNumber: input.startNumber,
    template: input.template,
    zeroPad: input.zeroPad
  })
  let dates: string[] | null = null
  if (input.schedule) {
    assertDate(input.schedule.startDate, 'start date')
    if (!input.schedule.startDate) throw new Error('Start date is required')
    dates = sequenceDates(input.schedule, titles.length)
  }
  return db.transaction((tx) =>
    titles.map((title, i) =>
      createTask(tx, {
        title,
        projectId: input.projectId,
        parentId: input.parentId,
        tagIds: input.tagIds,
        scheduledDate: dates?.[i] ?? null
      })
    )
  )
}

// ---------------------------------------------------------------------------
// Ordering

/**
 * Place `orderedIds` into the slots they occupy in a list (all tasks of one day,
 * or the whole backlog) and renumber that list 1..N so orders stay distinct.
 * Works for any visible subset of the list (filtered or grouped views).
 */
function renumber(tx: Db, list: 'day' | 'backlog', date: string | null, orderedIds: string[]): void {
  const column = list === 'day' ? tasks.dayOrder : tasks.backlogOrder
  const rows = tx
    .select({ id: tasks.id, order: column })
    .from(tasks)
    .where(list === 'day' ? eq(tasks.scheduledDate, date!) : isNull(tasks.scheduledDate))
    .orderBy(...(list === 'day' ? dayOrdering : backlogOrdering))
    .all()

  const finalIds = applySubsetOrder(
    rows.map((r) => r.id),
    orderedIds
  )
  const currentOrder = new Map(rows.map((r) => [r.id, r.order]))
  const key = list === 'day' ? 'dayOrder' : 'backlogOrder'
  finalIds.forEach((taskId, index) => {
    const order = index + 1
    if (currentOrder.get(taskId) !== order) {
      tx.update(tasks)
        .set({ [key]: order })
        .where(eq(tasks.id, taskId))
        .run()
    }
  })
}

/**
 * Reorder a subset of backlog tasks. The given tasks keep the slots they
 * already occupy in the global backlog order, but are placed into those slots
 * in `orderedIds` order. Works for both the flat and the grouped-by-project
 * list. Ids that are not in the backlog are ignored.
 */
export function reorderBacklog(db: Db, orderedIds: string[]): void {
  db.transaction((tx) => renumber(tx, 'backlog', null, orderedIds))
}

/** Reorder a subset of the tasks of one day (same slot semantics as `reorderBacklog`). */
export function reorderDay(db: Db, date: string, orderedIds: string[]): void {
  assertDate(date, 'date')
  db.transaction((tx) => renumber(tx, 'day', date, orderedIds))
}

/**
 * Drag-and-drop scheduling (design 4.3): set or clear a task's date and put it
 * at the requested position of the target list, in one transaction. Without
 * `orderedIds` the task is appended to the end of the target list.
 */
export function moveTask(db: Db, input: MoveTaskInput): Task {
  const { id, date, orderedIds } = input
  assertDate(date, 'date')
  if (orderedIds && !orderedIds.includes(id)) {
    throw new Error('orderedIds must include the moved task')
  }
  return db.transaction((tx) => {
    const current = requireTask(tx, id)
    if (current.isRecurring) {
      throw new Error('Recurring tasks follow their rule and cannot be scheduled by date')
    }
    if (date !== current.scheduledDate) {
      tx.update(tasks)
        .set({
          scheduledDate: date,
          ...(date ? { dayOrder: nextDayOrder(tx, date) } : { backlogOrder: nextBacklogOrder(tx) }),
          updatedAt: nowIso()
        })
        .where(eq(tasks.id, id))
        .run()
    }
    if (orderedIds) renumber(tx, date ? 'day' : 'backlog', date, orderedIds)
    return requireTask(tx, id)
  })
}
