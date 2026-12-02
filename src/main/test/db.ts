import { resolve } from 'node:path'
import { openDb, type OpenDbResult } from '../db/client'

export const MIGRATIONS = resolve(__dirname, '../../../drizzle')

/** Fresh in-memory database with all migrations applied. */
export function memoryDb(): OpenDbResult {
  return openDb(':memory:', MIGRATIONS)
}
