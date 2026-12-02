import { and, asc, eq, inArray, isNull, max, or, sql } from 'drizzle-orm'
import type {
  CompleteProjectOptions,
  CompleteProjectResult,
  CreateProjectInput,
  DeleteProjectOptions,
  DeleteProjectResult,
  Project,
  UpdateProjectInput
} from '@shared/types'
import type { Db } from '../db/client'
import { projects, tasks } from '../db/schema'
import { newId, nowIso, requireName } from './util'

/** All non-deleted projects, in sidebar order. */
export function listProjects(db: Db): Project[] {
  return db
    .select()
    .from(projects)
    .where(isNull(projects.deletedAt))
    .orderBy(asc(projects.sortOrder), asc(projects.createdAt))
    .all()
}

export function getProject(db: Db, id: string): Project | null {
  return db.select().from(projects).where(eq(projects.id, id)).get() ?? null
}

/** Throws unless the project exists and is not deleted. */
export function assertProjectUsable(db: Db, id: string): Project {
  const project = getProject(db, id)
  if (!project || project.deletedAt) throw new Error(`Project not found: ${id}`)
  return project
}

export function createProject(db: Db, input: CreateProjectInput): Project {
  const name = requireName(input.name, 'Project name')
  const { maxOrder } = db.select({ maxOrder: max(projects.sortOrder) }).from(projects).get() ?? {}
  const now = nowIso()
  return db
    .insert(projects)
    .values({
      id: newId(),
      name,
      color: input.color ?? null,
      sortOrder: (maxOrder ?? 0) + 1,
      createdAt: now,
      updatedAt: now
    })
    .returning()
    .get()
}

export function updateProject(db: Db, id: string, patch: UpdateProjectInput): Project {
  assertProjectUsable(db, id)
  const values: Partial<typeof projects.$inferInsert> = { updatedAt: nowIso() }
  if (patch.name !== undefined) values.name = requireName(patch.name, 'Project name')
  if (patch.color !== undefined) values.color = patch.color
  return db.update(projects).set(values).where(eq(projects.id, id)).returning().get()
}

export function countOpenTasks(db: Db, projectId: string): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, 'todo')))
    .get()
  return row?.n ?? 0
}

/** Throws unless tasks can be put into the project: it exists, is not deleted and is active. */
export function assertProjectAssignable(db: Db, id: string): Project {
  const project = assertProjectUsable(db, id)
  if (project.status !== 'active') {
    throw new Error(`Project "${project.name}" is completed; reopen it to add tasks`)
  }
  return project
}

/** Finish every open task of a project at once (archive or complete). */
function finishOpenTasks(tx: Db, projectId: string, status: 'archived' | 'done', now: string): void {
  // Subtasks share their parent's project, so whole families change together
  // and the parent/child rule (design 7.1) needs no extra syncing.
  tx.update(tasks)
    .set({ status, completedAt: now, updatedAt: now })
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, 'todo')))
    .run()
}

/**
 * Move the open tasks of a project to another project (or none). A subtask's
 * project follows its parent (design 3.3), so an open subtask takes its whole
 * family along, and a moved parent takes all of its subtasks.
 */
function moveOpenTasks(tx: Db, projectId: string, targetId: string | null, now: string): void {
  const open = tx
    .select({ id: tasks.id, parentId: tasks.parentId })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, 'todo')))
    .all()
  const roots = [...new Set(open.map((t) => t.parentId ?? t.id))]
  if (roots.length === 0) return
  tx.update(tasks)
    .set({ projectId: targetId, updatedAt: now })
    .where(
      and(
        eq(tasks.projectId, projectId),
        or(inArray(tasks.id, roots), inArray(tasks.parentId, roots))
      )
    )
    .run()
}

/**
 * Complete a project (design 7.3). While it has `todo` tasks (subtasks
 * included) it is refused with their count, unless `remaining` says to archive
 * them or move them to another active project / no project first.
 */
export function completeProject(
  db: Db,
  id: string,
  options: CompleteProjectOptions = {}
): CompleteProjectResult {
  return db.transaction((tx) => {
    const project = assertProjectUsable(tx, id)
    if (project.status === 'completed') throw new Error('Project is already completed')

    const openTaskCount = countOpenTasks(tx, id)
    const remaining = options.remaining
    if (openTaskCount > 0 && !remaining) return { ok: false, openTaskCount }

    const now = nowIso()
    if (openTaskCount > 0 && remaining) {
      if (remaining.action === 'archive') {
        finishOpenTasks(tx, id, 'archived', now)
      } else if (remaining.action === 'move') {
        if (remaining.projectId === id) throw new Error('Choose a different project to move tasks to')
        if (remaining.projectId) assertProjectAssignable(tx, remaining.projectId)
        moveOpenTasks(tx, id, remaining.projectId, now)
      } else {
        throw new Error('Unknown action for remaining tasks')
      }
    }

    const updated = tx
      .update(projects)
      .set({ status: 'completed', completedAt: now, updatedAt: now })
      .where(eq(projects.id, id))
      .returning()
      .get()
    return { ok: true, project: updated }
  })
}

/** Reopen a completed project (design 7.3). Its tasks keep their status. */
export function reopenProject(db: Db, id: string): Project {
  const project = assertProjectUsable(db, id)
  if (project.status === 'active') return project
  return db
    .update(projects)
    .set({ status: 'active', completedAt: null, updatedAt: nowIso() })
    .where(eq(projects.id, id))
    .returning()
    .get()
}

/**
 * Soft-delete a project (design 7.4); it and its tasks disappear from every
 * view but stay in the database. While it has `todo` tasks the delete is
 * refused with their count, unless `remaining` says to archive or complete
 * them first. Works for active and completed projects.
 */
export function deleteProject(db: Db, id: string, options: DeleteProjectOptions = {}): DeleteProjectResult {
  return db.transaction((tx) => {
    assertProjectUsable(tx, id)
    const openTaskCount = countOpenTasks(tx, id)
    const remaining = options.remaining
    if (openTaskCount > 0 && !remaining) return { ok: false, openTaskCount }

    const now = nowIso()
    if (openTaskCount > 0 && remaining) {
      if (remaining !== 'archive' && remaining !== 'complete') {
        throw new Error('Unknown action for remaining tasks')
      }
      finishOpenTasks(tx, id, remaining === 'archive' ? 'archived' : 'done', now)
    }
    tx.update(projects).set({ deletedAt: now, updatedAt: now }).where(eq(projects.id, id)).run()
    return { ok: true }
  })
}
