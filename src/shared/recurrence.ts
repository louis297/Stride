// Recurrence rules (design 5.1). A recurring task is a single row; its rule only
// decides on which days it appears in Today / Week.
import { addDays, daysBetween, isoWeekday } from './dates'
import type { RecurrenceRule } from './types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isDate(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
}

/**
 * Validate an untrusted rule and return a normalized copy (weekdays sorted and
 * de-duplicated, no unknown fields). Throws with a user-facing message.
 */
export function normalizeRule(input: unknown): RecurrenceRule {
  if (typeof input !== 'object' || input === null) throw new Error('Invalid recurrence rule')
  const raw = input as Record<string, unknown>
  if (!isDate(raw.start)) throw new Error('Recurrence start date is required (YYYY-MM-DD)')
  const range: { start: string; end?: string } = { start: raw.start }
  if (raw.end != null && raw.end !== '') {
    if (!isDate(raw.end)) throw new Error('Invalid recurrence end date (expected YYYY-MM-DD)')
    if (raw.end < raw.start) throw new Error('Recurrence end date is before its start date')
    range.end = raw.end
  }
  switch (raw.type) {
    case 'daily':
      return { type: 'daily', ...range }
    case 'weekly': {
      const days = raw.weekdays
      if (
        !Array.isArray(days) ||
        days.length === 0 ||
        !days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)
      ) {
        throw new Error('A weekly rule needs at least one weekday (1 = Monday ... 7 = Sunday)')
      }
      const weekdays = [...new Set(days as number[])].sort((a, b) => a - b)
      return { type: 'weekly', weekdays, ...range }
    }
    case 'interval': {
      const every = raw.every
      if (typeof every !== 'number' || !Number.isInteger(every) || every < 1 || every > 365) {
        throw new Error('Repeat interval must be a whole number of days between 1 and 365')
      }
      return { type: 'interval', every, ...range }
    }
    default:
      throw new Error('Unknown recurrence type')
  }
}

/** Whether a recurring task with `rule` appears on `date`. */
export function occursOn(rule: RecurrenceRule, date: string): boolean {
  if (date < rule.start) return false
  if (rule.end != null && date > rule.end) return false
  switch (rule.type) {
    case 'daily':
      return true
    case 'weekly':
      return rule.weekdays.includes(isoWeekday(date))
    case 'interval':
      // Counted from the start date: start, start + every, start + 2*every, ...
      return daysBetween(rule.start, date) % rule.every === 0
  }
}

/** All dates in `from`..`to` (inclusive) on which `rule` occurs, ascending. */
export function occurrencesBetween(rule: RecurrenceRule, from: string, to: string): string[] {
  const first = from < rule.start ? rule.start : from
  const last = rule.end != null && rule.end < to ? rule.end : to
  const result: string[] = []
  if (first > last) return result
  if (rule.type === 'interval') {
    // Jump straight to the first occurrence at or after `first`.
    const offset = daysBetween(rule.start, first) % rule.every
    for (let d = offset === 0 ? first : addDays(first, rule.every - offset); d <= last; d = addDays(d, rule.every)) {
      result.push(d)
    }
    return result
  }
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (occursOn(rule, d)) result.push(d)
  }
  return result
}

/**
 * How a recurring task looks on one day (design 4.3):
 * - `done`: the day has a ProgressLog (check-in or amount)
 * - `skipped`: a past day without a record (greyed, never red)
 * - `open`: today, not yet recorded
 * - `upcoming`: a future day (cannot be recorded yet)
 */
export type RecurringDayState = 'done' | 'skipped' | 'open' | 'upcoming'

export function recurringDayState(date: string, today: string, logCount: number): RecurringDayState {
  if (logCount > 0) return 'done'
  if (date < today) return 'skipped'
  return date === today ? 'open' : 'upcoming'
}
