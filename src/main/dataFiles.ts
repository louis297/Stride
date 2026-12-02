// File-level data actions behind "Export JSON" / "Import JSON" (design 8), shared
// by the application menu and the Settings page. Dialogs are native.
import { readFileSync, writeFileSync } from 'node:fs'
import { app, BrowserWindow, dialog, shell } from 'electron'
import type Database from 'better-sqlite3'
import type { DataCounts, ExportResult, ImportResult } from '@shared/types'
import { toIsoDate } from '@shared/dates'
import { backupDatabase } from './backup'
import type { Db } from './db/client'
import { countsOf, exportData, importData, parseExport } from './services/data'

export interface DataContext {
  db: Db
  sqlite: Database.Database
  dataDir: string
  backupDir: string
}

const JSON_FILTERS = [{ name: 'Stride export', extensions: ['json'] }]

const describe = (c: DataCounts): string =>
  `${c.tasks} tasks, ${c.projects} projects, ${c.tags} tags, ${c.progressLogs} progress records`

/** Ask for a path and write a full JSON export there. null = cancelled. */
export async function exportToFile(ctx: DataContext, win: BrowserWindow | null): Promise<ExportResult | null> {
  const options = {
    title: 'Export JSON',
    defaultPath: `stride-export-${toIsoDate(new Date())}.json`,
    filters: JSON_FILTERS
  }
  const { canceled, filePath } = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  if (canceled || !filePath) return null
  const file = exportData(ctx.db)
  writeFileSync(filePath, JSON.stringify(file, null, 2), 'utf8')
  return { path: filePath, counts: countsOf(file.data) }
}

/**
 * Pick an export file, confirm that it replaces all current data, back up the
 * current database, then import. null = cancelled. The caller reloads the UI.
 */
export async function importFromFile(ctx: DataContext, win: BrowserWindow | null): Promise<ImportResult | null> {
  const openOptions = { title: 'Import JSON', filters: JSON_FILTERS, properties: ['openFile' as const] }
  const picked = win ? await dialog.showOpenDialog(win, openOptions) : await dialog.showOpenDialog(openOptions)
  const path = picked.filePaths[0]
  if (picked.canceled || !path) return null

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw new Error('The file could not be read as JSON')
  }
  const file = parseExport(raw)

  const confirmOptions = {
    type: 'warning' as const,
    title: 'Import JSON',
    message: 'Replace all current data?',
    detail:
      `The file contains ${describe(countsOf(file.data))}.\n\n` +
      'Everything currently in Stride will be replaced. A backup of the current data is made first.',
    buttons: ['Cancel', 'Replace data'],
    defaultId: 0,
    cancelId: 0
  }
  const { response } = win
    ? await dialog.showMessageBox(win, confirmOptions)
    : await dialog.showMessageBox(confirmOptions)
  if (response !== 1) return null

  const backupPath = backupDatabase(ctx.sqlite, ctx.backupDir, { label: 'pre-import' })
  const counts = importData(ctx.db, file)
  return { path, counts, backupPath }
}

export async function openBackupFolder(ctx: DataContext): Promise<void> {
  const error = await shell.openPath(ctx.backupDir)
  if (error) throw new Error(error)
}

export function appInfo(ctx: DataContext) {
  return { version: app.getVersion(), dataDir: ctx.dataDir, backupDir: ctx.backupDir }
}

/** Message for a finished export / import, shown natively by the menu. */
export function summary(kind: 'export' | 'import', counts: DataCounts): string {
  return `${kind === 'export' ? 'Exported' : 'Imported'} ${describe(counts)}.`
}
