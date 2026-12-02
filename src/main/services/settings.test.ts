import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '../db/client'
import { settings } from '../db/schema'
import { memoryDb } from '../test/db'
import { DEFAULT_SETTINGS, getSettings, updateSettings } from './settings'

let db: Db
let close: () => void

beforeEach(() => ({ db, close } = memoryDb()))
afterEach(() => close())

describe('settings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS)
    expect(getSettings(db).weekStart).toBe(1)
  })

  it('stores and overwrites values', () => {
    expect(updateSettings(db, { weekStart: 7 }).weekStart).toBe(7)
    expect(updateSettings(db, { weekStart: 1 }).weekStart).toBe(1)
    expect(getSettings(db).weekStart).toBe(1)
    expect(db.select().from(settings).all()).toHaveLength(1)
  })

  it('rejects unknown keys and invalid values', () => {
    expect(() => updateSettings(db, { weekStart: 3 as never })).toThrow(/Invalid value/)
    expect(() => updateSettings(db, { theme: 'dark' } as never)).toThrow(/Unknown setting/)
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS)
  })

  it('ignores unknown or broken stored rows', () => {
    db.insert(settings).values([{ key: 'weekStart', value: 'sunday' }, { key: 'old', value: 1 }]).run()
    expect(getSettings(db)).toEqual(DEFAULT_SETTINGS)
  })
})
