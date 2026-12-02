import Database, { type RunResult } from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'
import * as schema from './schema'

/** A database handle or a transaction; services accept either. */
export type Db = BaseSQLiteDatabase<'sync', RunResult, typeof schema>

export interface OpenDbResult {
  db: Db
  close(): void
}

/**
 * Open (or create) the SQLite database at `filename` and apply pending migrations.
 * Pass ":memory:" for an in-memory database (tests).
 */
export function openDb(filename: string, migrationsFolder: string): OpenDbResult {
  const sqlite = new Database(filename)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  const db = drizzle(sqlite, { schema })
  migrate(db, { migrationsFolder })
  return { db, close: () => sqlite.close() }
}
