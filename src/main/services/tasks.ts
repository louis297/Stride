import { and, asc, eq, inArray, isNull, max, or, type SQL } from 'drizzle-orm'
import type {
  CreateTaskInput,
  Task,
  TaskFilter,
  UpdateTaskInput
} from '@shared/types'
import { applySubsetOrder } from '@shared/ordering'
import type { Db } from '../db/client'
import { projects, tags, taskTags, tasks } from '../db/schema'
import { assertProjectUsable } from './projects'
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

function withTags(db: Db, rows: TaskRow[]): Task[] {
  const tagMap = loadTagIds(db, rows.map((r) => r.id))
  return rows.map((r) => ({ ...r, tagIds: tagMap.get(r.id) ?? [] }))
}

/** Tasks without a project, or whose project is not deleted. */
const projectNotDeleted: SQL = or(isNull(tasks.projectId), isNull(projects.deletedAt))!

/** Tasks without a project, or whose project is active (not completed, not deleted). */
const projectActive: SQL = or(
  isNull(tasks.projectId),
  and(eq(projects.status, 'active'), isNull(projects.deletedAt))
)!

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
  return row ? withTags(db, [row])[0] : null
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
  return withTags(db, rows)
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
    [asc(tasks.backlogOrder), asc(tasks.createdAt), asc(tasks.id)]
  )
  return withTags(db, rows)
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
  if (input.projectId) assertProjectUsable(db, input.projectId)

  return db.transaction((tx) => {
    const now = nowIso()
    const id = newId()
    const scheduledDate = input.scheduledDate ?? null
    tx.insert(tasks)
      .values({
        id,
        title,
        notes: input.notes ?? null,
        projectId: input.projectId ?? null,
        scheduledDate,
        dayOrder: scheduledDate ? nextDayOrder(tx, scheduledDate) : 0,
        backlogOrder: nextBacklogOrder(tx),
        urgent: input.urgent ?? false,
        important: input.important ?? false,
        createdAt: now,
        updatedAt: now
      })
      .run()
    if (input.tagIds?.length) replaceTags(tx, id, input.tagIds)
    return requireTask(tx, id)
  })
}

export function updateTask(db: Db, id: string, patch: UpdateTaskInput): Task {
  return db.transaction((tx) => {
    const current = requireTask(tx, id)
    const values: Partial<typeof tasks.$inferInsert> = { updatedAt: nowIso() }

    if (patch.title !== undefined) values.title = requireName(patch.title, 'Task title')
    if (patch.notes !== undefined) values.notes = patch.notes
    if (patch.urgent !== undefined) values.urgent = patch.urgent
    if (patch.important !== undefined) values.important = patch.important

    if (patch.status !== undefined && patch.status !== current.status) {
      values.status = patch.status
      values.completedAt = patch.status === 'todo' ? null : values.updatedAt
    }

    if (patch.scheduledDate !== undefined && patch.scheduledDate !== current.scheduledDate) {
      assertDate(patch.scheduledDate, 'scheduled date')
      values.scheduledDate = patch.scheduledDate
      // Moved tasks go to the end of their new day / of the backlog.
      if (patch.scheduledDate) values.dayOrder = nextDayOrder(tx, patch.scheduledDate)
      else values.backlogOrder = nextBacklogOrder(tx)
    }

    if (patch.projectId !== undefined && patch.projectId !== current.projectId) {
      if (current.parentId) throw new Error("A subtask's project follows its parent task")
      if (patch.projectId) assertProjectUsable(tx, patch.projectId)
      values.projectId = patch.projectId
      // Subtasks always follow their parent's project (design 3.3).
      tx.update(tasks)
        .set({ projectId: patch.projectId, updatedAt: values.updatedAt })
        .where(eq(tasks.parentId, id))
        .run()
    }

    tx.update(tasks).set(values).where(eq(tasks.id, id)).run()
    if (patch.tagIds !== undefined) replaceTags(tx, id, patch.tagIds)
    return requireTask(tx, id)
  })
}

/** Delete a task; subtasks, tag links and progress logs go with it (FK cascade). */
export function deleteTask(db: Db, id: string): void {
  db.delete(tasks).where(eq(tasks.id, id)).run()
}

/**
 * Reorder a subset of backlog tasks. The given tasks keep the slots they
 * already occupy in the global backlog order, but are placed into those slots
 * in `orderedIds` order. Works for both the flat and the grouped-by-project
 * list. The whole backlog is renumbered 1..N so orders stay distinct.
 */
export function reorderBacklog(db: Db, orderedIds: string[]): void {
  db.transaction((tx) => {
    const backlog = tx
      .select({ id: tasks.id, backlogOrder: tasks.backlogOrder })
      .from(tasks)
      .where(isNull(tasks.scheduledDate))
      .orderBy(asc(tasks.backlogOrder), asc(tasks.createdAt), asc(tasks.id))
      .all()

    const finalIds = applySubsetOrder(
      backlog.map((t) => t.id),
      orderedIds
    )
    const currentOrder = new Map(backlog.map((t) => [t.id, t.backlogOrder]))

    finalIds.forEach((taskId, index) => {
      const order = index + 1
      if (currentOrder.get(taskId) !== order) {
        tx.update(tasks).set({ backlogOrder: order }).where(eq(tasks.id, taskId)).run()
      }
    })
  })
}
