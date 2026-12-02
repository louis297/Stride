// Pure naming and scheduling logic for sequence tasks (design 7.2).
import { addDays, isoWeekday } from './dates'

export const DEFAULT_SEQUENCE_TEMPLATE = '{name}_{n}'
export const MAX_SEQUENCE_COUNT = 500

export interface SequenceNaming {
  /** Base name, substituted for `{name}`. */
  name: string
  count: number
  /** First number (default 1). */
  startNumber?: number
  /** Title template; must contain `{n}`. `{name}` is optional. */
  template?: string
  /**
   * Zero-pad numbers to a common width: the digits of the largest number, but
   * at least 2 (so 1..9 become 01..09, and 1..120 become 001..120).
   */
  zeroPad?: boolean
}

export function validateSequenceNaming({
  name,
  count,
  startNumber = 1,
  template = DEFAULT_SEQUENCE_TEMPLATE
}: SequenceNaming): void {
  if (!Number.isInteger(count) || count < 1 || count > MAX_SEQUENCE_COUNT) {
    throw new Error(`Count must be a whole number from 1 to ${MAX_SEQUENCE_COUNT}`)
  }
  if (!Number.isInteger(startNumber) || startNumber < 0) {
    throw new Error('Start number must be a whole number, 0 or more')
  }
  if (!template.includes('{n}')) throw new Error('The name template must contain {n}')
  if (template.includes('{name}') && !name.trim()) throw new Error('Base name cannot be empty')
}

/** Titles of a sequence, in numbering order. */
export function sequenceTitles(naming: SequenceNaming): string[] {
  validateSequenceNaming(naming)
  const { name, count, startNumber = 1, template = DEFAULT_SEQUENCE_TEMPLATE, zeroPad = false } = naming
  const last = startNumber + count - 1
  const width = zeroPad ? Math.max(2, String(last).length) : 0
  return Array.from({ length: count }, (_, i) => {
    const n = String(startNumber + i).padStart(width, '0')
    return template.replaceAll('{name}', name.trim()).replaceAll('{n}', n).trim()
  })
}

export interface SequenceSchedule {
  /** Date of the first task ("YYYY-MM-DD"). */
  startDate: string
  /** Days between consecutive tasks (>= 1). With `skipWeekends`, counts weekdays only. */
  everyDays: number
  /** Never schedule on Saturday or Sunday. */
  skipWeekends: boolean
}

const isWeekend = (iso: string) => isoWeekday(iso) >= 6

function nextWeekday(iso: string): string {
  let d = iso
  while (isWeekend(d)) d = addDays(d, 1)
  return d
}

/**
 * Dates for `count` sequence tasks. With `skipWeekends`, a weekend start moves
 * to Monday and steps count weekdays, e.g. every 2 days from Monday gives
 * Mon, Wed, Fri, Tue, Thu, ...
 */
export function sequenceDates(schedule: SequenceSchedule, count: number): string[] {
  const { startDate, everyDays, skipWeekends } = schedule
  if (!Number.isInteger(everyDays) || everyDays < 1) {
    throw new Error('"Every N days" must be a whole number, 1 or more')
  }
  const dates: string[] = []
  let current = skipWeekends ? nextWeekday(startDate) : startDate
  for (let i = 0; i < count; i++) {
    dates.push(current)
    if (!skipWeekends) {
      current = addDays(current, everyDays)
    } else {
      for (let step = 0; step < everyDays; step++) current = nextWeekday(addDays(current, 1))
    }
  }
  return dates
}
