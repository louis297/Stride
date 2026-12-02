import type { Settings, UpdateSettingsInput } from '@shared/types'
import type { Db } from '../db/client'
import { settings } from '../db/schema'

export const DEFAULT_SETTINGS: Settings = { weekStart: 1 }

type Validators = { [K in keyof Settings]: (value: unknown) => value is Settings[K] }

const validators: Validators = {
  weekStart: (v): v is Settings['weekStart'] => v === 1 || v === 7
}

const isKey = (key: string): key is keyof Settings => Object.hasOwn(validators, key)

/** All settings; unknown or invalid stored values fall back to the defaults. */
export function getSettings(db: Db): Settings {
  const result: Settings = { ...DEFAULT_SETTINGS }
  const out = result as Record<keyof Settings, unknown>
  for (const row of db.select().from(settings).all()) {
    if (isKey(row.key) && validators[row.key](row.value)) out[row.key] = row.value
  }
  return result
}

/** Change some settings; rejects unknown keys and invalid values. */
export function updateSettings(db: Db, patch: UpdateSettingsInput): Settings {
  return db.transaction((tx) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue
      if (!isKey(key)) throw new Error(`Unknown setting "${key}"`)
      if (!validators[key](value)) throw new Error(`Invalid value for setting "${key}"`)
      tx.insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } })
        .run()
    }
    return getSettings(tx)
  })
}
