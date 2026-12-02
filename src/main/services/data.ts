// JSON export / import of the whole database (design 8).
// An export is a full dump; an import replaces everything with the file's contents.
import { sql } from 'drizzle-orm'
import { normalizeRule } from '@shared/recurrence'
import type { DataCounts } from '@shared/types'
import type { Db } from '../db/client'
import { progressLogs, projects, settings, tags, tasks, taskTags } from '../db/schema'

export const EXPORT_FORMAT = 1

export interface ExportFile {
  app: 'stride'
  format: typeof EXPORT_FORMAT
  exportedAt: string
  data: ExportData
}

export interface ExportData {
  projects: (typeof projects.$inferSelect)[]
  tags: (typeof tags.$inferSelect)[]
  tasks: (typeof tasks.$inferSelect)[]
  taskTags: (typeof taskTags.$inferSelect)[]
  progressLogs: (typeof progressLogs.$inferSelect)[]
  settings: (typeof settings.$inferSelect)[]
}

export function countsOf(data: ExportData): DataCounts {
  return {
    projects: data.projects.length,
    tags: data.tags.length,
    tasks: data.tasks.length,
    progressLogs: data.progressLogs.length
  }
}

/** Dump every table, including soft-deleted projects. */
export function exportData(db: Db, now = new Date()): ExportFile {
  return {
    app: 'stride',
    format: EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    data: {
      projects: db.select().from(projects).all(),
      tags: db.select().from(tags).all(),
      tasks: db.select().from(tasks).all(),
      taskTags: db.select().from(taskTags).all(),
      progressLogs: db.select().from(progressLogs).all(),
      settings: db.select().from(settings).all()
    }
  }
}

// --- validation -----------------------------------------------------------

type Kind = 'string' | 'string?' | 'number' | 'number?' | 'boolean' | 'any'

const SHAPES: Record<keyof ExportData, Record<string, Kind>> = {
  projects: {
    id: 'string',
    name: 'string',
    color: 'string?',
    status: 'string',
    completedAt: 'string?',
    deletedAt: 'string?',
    sortOrder: 'number',
    createdAt: 'string',
    updatedAt: 'string'
  },
  tags: { id: 'string', name: 'string', color: 'string?' },
  tasks: {
    id: 'string',
    title: 'string',
    notes: 'string?',
    projectId: 'string?',
    parentId: 'string?',
    status: 'string',
    completedAt: 'string?',
    scheduledDate: 'string?',
    dayOrder: 'number',
    backlogOrder: 'number',
    urgent: 'boolean',
    important: 'boolean',
    isRecurring: 'boolean',
    recurrenceRule: 'any',
    hasProgress: 'boolean',
    progressUnit: 'string?',
    progressTarget: 'number?',
    createdAt: 'string',
    updatedAt: 'string'
  },
  taskTags: { taskId: 'string', tagId: 'string' },
  progressLogs: {
    id: 'string',
    taskId: 'string',
    date: 'string',
    amount: 'number?',
    note: 'string?',
    createdAt: 'string'
  },
  settings: { key: 'string', value: 'any' }
}

const ENUMS: Partial<Record<keyof ExportData, Record<string, readonly string[]>>> = {
  projects: { status: ['active', 'completed'] },
  tasks: { status: ['todo', 'done', 'archived'] }
}

function matches(value: unknown, kind: Kind): boolean {
  if (kind === 'any') return true
  const optional = kind.endsWith('?')
  if (value === null || value === undefined) return optional
  const base = optional ? kind.slice(0, -1) : kind
  if (base === 'number') return typeof value === 'number' && Number.isFinite(value)
  return typeof value === base
}

/**
 * Check that `input` is a Stride export and return it typed. Throws a
 * user-facing message naming the first problem. Relations (foreign keys,
 * unique names) are checked by SQLite during the import.
 */
export function parseExport(input: unknown): ExportFile {
  if (typeof input !== 'object' || input === null || (input as { app?: unknown }).app !== 'stride') {
    throw new Error('This file is not a Stride export')
  }
  const file = input as Record<string, unknown>
  if (file.format !== EXPORT_FORMAT) {
    throw new Error(`Unsupported export format ${String(file.format)} (expected ${EXPORT_FORMAT})`)
  }
  const data = file.data as Record<string, unknown> | undefined
  if (typeof data !== 'object' || data === null) throw new Error('The export has no data')

  const clean = {} as Record<keyof ExportData, Record<string, unknown>[]>
  for (const table of Object.keys(SHAPES) as (keyof ExportData)[]) {
    // Older exports may lack optional tables such as settings.
    const rows = data[table] ?? (table === 'settings' ? [] : undefined)
    if (!Array.isArray(rows)) throw new Error(`The export is missing "${table}"`)
    const shape = SHAPES[table]
    const enums = ENUMS[table] ?? {}
    clean[table] = rows.map((row: unknown, i) => {
      if (typeof row !== 'object' || row === null) throw new Error(`${table}[${i}] is not an object`)
      const r = row as Record<string, unknown>
      const out: Record<string, unknown> = {}
      for (const [field, kind] of Object.entries(shape)) {
        if (!matches(r[field], kind)) throw new Error(`${table}[${i}].${field} is missing or invalid`)
        if (enums[field] && !enums[field].includes(r[field] as string)) {
          throw new Error(`${table}[${i}].${field} has an unknown value "${String(r[field])}"`)
        }
        out[field] = r[field] ?? null
      }
      if (table === 'tasks' && out.recurrenceRule != null) {
        try {
          out.recurrenceRule = normalizeRule(out.recurrenceRule)
        } catch (e) {
          throw new Error(`${table}[${i}].recurrenceRule: ${(e as Error).message}`)
        }
      }
      return out
    })
  }
  return { ...(file as unknown as ExportFile), data: clean as unknown as ExportData }
}

// --- import ---------------------------------------------------------------

const CHUNK = 200

function insertAll<T>(rows: T[], insert: (chunk: T[]) => void): void {
  for (let i = 0; i < rows.length; i += CHUNK) insert(rows.slice(i, i + CHUNK))
}

/**
 * Replace all data with an export (already parsed). Runs in one transaction:
 * on any error (e.g. a broken reference) nothing changes.
 */
export function importData(db: Db, file: ExportFile): DataCounts {
  const { data } = file
  db.transaction((tx) => {
    // Rows reference each other (subtasks, tags); check foreign keys at commit.
    tx.run(sql`PRAGMA defer_foreign_keys = ON`)
    tx.delete(progressLogs).run()
    tx.delete(taskTags).run()
    tx.delete(tasks).run()
    tx.delete(tags).run()
    tx.delete(projects).run()
    tx.delete(settings).run()
    insertAll(data.projects, (c) => tx.insert(projects).values(c).run())
    insertAll(data.tags, (c) => tx.insert(tags).values(c).run())
    insertAll(data.tasks, (c) => tx.insert(tasks).values(c).run())
    insertAll(data.taskTags, (c) => tx.insert(taskTags).values(c).run())
    insertAll(data.progressLogs, (c) => tx.insert(progressLogs).values(c).run())
    insertAll(data.settings, (c) => tx.insert(settings).values(c).run())
  })
  return countsOf(data)
}
