import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupDatabase, backupFileName, backupsToPrune, hasTables } from './backup'

describe('backup names and pruning', () => {
  it('builds sortable UTC names', () => {
    expect(backupFileName(new Date('2026-12-02T09:30:05.123Z'))).toBe('stride-20261202-093005-123.db')
    expect(backupFileName(new Date('2026-12-02T09:30:05.123Z'), 'pre-import')).toBe(
      'stride-20261202-093005-123-pre-import.db'
    )
  })

  it('keeps the newest N backups and ignores other files', () => {
    const names = [
      'stride-20261203-000000-000.db',
      'notes.txt',
      'stride-20261201-000000-000.db',
      'stride-20261202-000000-000-pre-import.db',
      'stride.db'
    ]
    expect(backupsToPrune(names, 2)).toEqual(['stride-20261201-000000-000.db'])
    expect(backupsToPrune(names, 10)).toEqual([])
    expect(backupsToPrune(names, 0)).toHaveLength(3)
  })
})

describe('backupDatabase', () => {
  let dir: string
  let db: Database.Database

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'stride-backup-'))
    db = new Database(join(dir, 'stride.db'))
    db.pragma('journal_mode = WAL')
  })
  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('copies the database, including uncheckpointed WAL data', () => {
    expect(hasTables(db)).toBe(false)
    db.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('hello')")
    expect(hasTables(db)).toBe(true)

    const path = backupDatabase(db, join(dir, 'backups'), { now: new Date('2026-12-02T00:00:00Z') })
    expect(path).toBe(join(dir, 'backups', 'stride-20261202-000000-000.db'))
    const copy = new Database(path, { readonly: true })
    expect(copy.prepare('SELECT x FROM t').get()).toEqual({ x: 'hello' })
    copy.close()
  })

  it('never overwrites a backup with the same timestamp and prunes to `keep`', () => {
    db.exec('CREATE TABLE t (x)')
    const backups = join(dir, 'backups')
    const now = new Date('2026-12-02T00:00:00Z')
    backupDatabase(db, backups, { now })
    backupDatabase(db, backups, { now })
    expect(readdirSync(backups).sort()).toEqual([
      'stride-20261202-000000-000.db',
      'stride-20261202-000000-001.db'
    ])

    writeFileSync(join(backups, 'keep-me.txt'), '')
    for (let i = 1; i <= 5; i++) backupDatabase(db, backups, { now: new Date(now.getTime() + i * 1000), keep: 3 })
    expect(readdirSync(backups).sort()).toEqual([
      'keep-me.txt',
      'stride-20261202-000003-000.db',
      'stride-20261202-000004-000.db',
      'stride-20261202-000005-000.db'
    ])
  })
})
