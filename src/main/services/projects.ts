import { and, asc, eq, isNull, max, sql } from 'drizzle-orm'
import type {
  CreateProjectInput,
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

/**
 * Soft-delete a project (design 7.4). Projects that still have `todo` tasks are
 * refused for now; the archive/complete-remaining flow is part of M5.
 */
export function deleteProject(db: Db, id: string): DeleteProjectResult {
  assertProjectUsable(db, id)
  const openTaskCount = countOpenTasks(db, id)
  if (openTaskCount > 0) return { ok: false, openTaskCount }
  const now = nowIso()
  db.update(projects).set({ deletedAt: now, updatedAt: now }).where(eq(projects.id, id)).run()
  return { ok: true }
}
