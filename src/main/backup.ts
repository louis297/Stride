// Automatic database backups (design 8): one at every startup, before migrations
// run, plus one before each JSON import. Only the newest BACKUP_KEEP are kept.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'

export const BACKUP_KEEP = 10

const BACKUP_RE = /^stride-\d{8}-\d{6}-\d{3}(-[a-z-]+)?\.db$/

/** "stride-20261202-093005-123.db" (UTC, so names sort chronologically). */
export function backupFileName(now: Date, label?: string): string {
  const iso = now.toISOString() // 2026-12-02T09:30:05.123Z
  const stamp = `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 19).replaceAll(':', '')}-${iso.slice(20, 23)}`
  return `stride-${stamp}${label ? `-${label}` : ''}.db`
}

/** Backup files to delete so that only the newest `keep` remain. Ignores other files. */
export function backupsToPrune(fileNames: string[], keep: number): string[] {
  const backups = fileNames.filter((n) => BACKUP_RE.test(n)).sort()
  return backups.slice(0, Math.max(0, backups.length - keep))
}

/** Whether the database has any tables yet (a brand-new file has none). */
export function hasTables(sqlite: Database.Database): boolean {
  const row = sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get() as {
    n: number
  }
  return row.n > 0
}

/**
 * Write a consistent copy of the open database into `dir` (VACUUM INTO also
 * captures WAL contents), then prune old backups. Returns the backup's path.
 */
export function backupDatabase(
  sqlite: Database.Database,
  dir: string,
  options: { now?: Date; label?: string; keep?: number } = {}
): string {
  const { now = new Date(), label, keep = BACKUP_KEEP } = options
  mkdirSync(dir, { recursive: true })
  // VACUUM INTO refuses an existing file; on a name clash use the next millisecond.
  let ms = now.getTime()
  while (existsSync(join(dir, backupFileName(new Date(ms), label)))) ms++
  const path = join(dir, backupFileName(new Date(ms), label))
  sqlite.prepare('VACUUM INTO ?').run(path)
  for (const old of backupsToPrune(readdirSync(dir), keep)) rmSync(join(dir, old), { force: true })
  return path
}
