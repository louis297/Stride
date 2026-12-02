import { randomUUID } from 'node:crypto'

export const newId = (): string => randomUUID()

export const nowIso = (): string => new Date().toISOString()

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Validate a "YYYY-MM-DD" date string (or null). */
export function assertDate(value: string | null | undefined, field: string): void {
  if (value == null) return
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`Invalid ${field}: expected YYYY-MM-DD, got "${value}"`)
  }
}

export function requireName(value: string | undefined, what: string): string {
  const name = (value ?? '').trim()
  if (!name) throw new Error(`${what} cannot be empty`)
  return name
}
