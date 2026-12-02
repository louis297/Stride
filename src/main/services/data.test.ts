import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { memoryDb } from '../test/db'
import { exportData, importData, parseExport, type ExportFile } from './data'
import { addProgressLog, listProgressLogs } from './progress'
import { createProject, deleteProject, listProjects } from './projects'
import { getSettings, updateSettings } from './settings'
import { createTag, listTags } from './tags'
import { createTask, getTask, listTasks } from './tasks'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

/** A database with one of everything, exported. */
function sample(): ExportFile {
  const project = createProject(db, { name: 'Book', color: '#228be6' })
  const gone = createProject(db, { name: 'Old' })
  deleteProject(db, gone.id)
  const tag = createTag(db, { name: 'deep' })
  const parent = createTask(db, { title: 'Write', projectId: project.id, tagIds: [tag.id], urgent: true })
  createTask(db, { title: 'Chapter 1', parentId: parent.id, scheduledDate: '2026-12-03' })
  const habit = createTask(db, {
    title: 'Read',
    recurrenceRule: { type: 'weekly', weekdays: [1, 3], start: '2026-11-01' },
    hasProgress: true,
    progressUnit: 'pages'
  })
  addProgressLog(db, { taskId: habit.id, date: '2026-12-02', amount: 12, note: 'nice' })
  updateSettings(db, { weekStart: 7 })
  return exportData(db, new Date('2026-12-02T10:00:00Z'))
}

/** Round-trip through JSON, as a file would. */
const viaJson = (file: ExportFile): unknown => JSON.parse(JSON.stringify(file))

describe('export', () => {
  it('dumps every table, including soft-deleted projects', () => {
    const file = sample()
    expect(file).toMatchObject({ app: 'stride', format: 1, exportedAt: '2026-12-02T10:00:00.000Z' })
    expect(file.data.projects.map((p) => p.name).sort()).toEqual(['Book', 'Old'])
    expect(file.data.projects.find((p) => p.name === 'Old')!.deletedAt).not.toBeNull()
    expect(file.data.tasks).toHaveLength(3)
    expect(file.data.taskTags).toHaveLength(1)
    expect(file.data.progressLogs).toHaveLength(1)
    expect(file.data.settings).toEqual([{ key: 'weekStart', value: 7 }])
  })
})

describe('import', () => {
  it('restores an export exactly (round trip)', () => {
    const file = sample()
    const other = memoryDb()
    try {
      createTask(other.db, { title: 'Will be replaced' })
      const counts = importData(other.db, parseExport(viaJson(file)))
      expect(counts).toEqual({ projects: 2, tags: 1, tasks: 3, progressLogs: 1 })
      // Exporting again yields the same data.
      expect(exportData(other.db, new Date('2026-12-02T10:00:00Z'))).toEqual(file)
      expect(getSettings(other.db).weekStart).toBe(7)
      const tasks = listTasks(other.db)
      expect(tasks.map((t) => t.title).sort()).toEqual(['Chapter 1', 'Read', 'Write'])
      const sub = tasks.find((t) => t.title === 'Chapter 1')!
      expect(sub.parentTitle).toBe('Write')
      expect(getTask(other.db, sub.parentId!)!.tagIds).toHaveLength(1)
      const habit = tasks.find((t) => t.title === 'Read')!
      expect(habit.recurrenceRule).toEqual({ type: 'weekly', weekdays: [1, 3], start: '2026-11-01' })
      expect(listProgressLogs(other.db, habit.id)[0]).toMatchObject({ amount: 12, note: 'nice' })
    } finally {
      other.close()
    }
  })

  it('replaces existing data instead of merging', () => {
    const file = sample()
    createTask(db, { title: 'Added after the export' })
    createTag(db, { name: 'extra' })
    importData(db, parseExport(viaJson(file)))
    expect(listTasks(db).map((t) => t.title)).not.toContain('Added after the export')
    expect(listTags(db).map((t) => t.name)).toEqual(['deep'])
  })

  it('changes nothing when a reference is broken', () => {
    const file = sample()
    const broken = viaJson(file) as ExportFile
    broken.data.taskTags[0].tagId = 'missing-tag'
    createTask(db, { title: 'Still here' })
    const now = new Date('2026-12-02T10:00:00Z')
    const before = exportData(db, now)
    expect(() => importData(db, parseExport(broken))).toThrow(/FOREIGN KEY/)
    expect(exportData(db, now)).toEqual(before)
    expect(listProjects(db).length).toBeGreaterThan(0)
  })

  it('imports an empty export', () => {
    sample()
    const empty = memoryDb()
    try {
      importData(db, parseExport(viaJson(exportData(empty.db))))
      expect(listTasks(db)).toEqual([])
      expect(listProjects(db)).toEqual([])
    } finally {
      empty.close()
    }
  })
})

describe('parseExport', () => {
  let base: ExportFile
  beforeEach(() => {
    base = sample()
  })
  const valid = () => viaJson(base) as ExportFile

  it('rejects files that are not Stride exports', () => {
    expect(() => parseExport(null)).toThrow(/not a Stride export/)
    expect(() => parseExport({ tasks: [] })).toThrow(/not a Stride export/)
    expect(() => parseExport({ ...valid(), format: 99 })).toThrow(/Unsupported export format 99/)
    expect(() => parseExport({ app: 'stride', format: 1 })).toThrow(/no data/)
  })

  it('names the first invalid row', () => {
    const missing = valid()
    delete (missing.data as Partial<ExportFile['data']>).tags
    expect(() => parseExport(missing)).toThrow(/missing "tags"/)

    const badTitle = valid()
    ;(badTitle.data.tasks[1] as { title: unknown }).title = 42
    expect(() => parseExport(badTitle)).toThrow(/tasks\[1\]\.title/)

    const badStatus = valid()
    ;(badStatus.data.tasks[0] as { status: string }).status = 'doing'
    expect(() => parseExport(badStatus)).toThrow(/tasks\[0\]\.status has an unknown value "doing"/)

    const badRule = valid()
    const habit = badRule.data.tasks.find((t) => t.recurrenceRule)!
    habit.recurrenceRule = { type: 'weekly', weekdays: [], start: '2026-11-01' }
    expect(() => parseExport(badRule)).toThrow(/recurrenceRule: A weekly rule/)
  })

  it('accepts exports without settings and drops unknown fields', () => {
    const file = valid() as unknown as { data: Record<string, unknown[]> }
    delete file.data.settings
    ;(file.data.tags[0] as Record<string, unknown>).extra = 'x'
    const parsed = parseExport(file)
    expect(parsed.data.settings).toEqual([])
    expect(parsed.data.tags[0]).toEqual({ id: expect.any(String), name: 'deep', color: null })
  })
})
