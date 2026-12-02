// Pure calendar-date helpers for "YYYY-MM-DD" strings (local calendar days).
// Arithmetic runs in UTC so that DST changes never shift a day.

const DAY_MS = 86_400_000

function toUtcMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtcMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Local calendar date of a `Date` as "YYYY-MM-DD". */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(iso: string, days: number): string {
  return fromUtcMs(toUtcMs(iso) + days * DAY_MS)
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS)
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(iso: string): number {
  const day = new Date(toUtcMs(iso)).getUTCDay()
  return day === 0 ? 7 : day
}

/** First day of a week: 1 = Monday, 7 = Sunday. */
export type WeekStart = 1 | 7

/** First day of the week that contains `iso`. */
export function startOfWeek(iso: string, weekStart: WeekStart = 1): string {
  const offset = (isoWeekday(iso) - weekStart + 7) % 7
  return addDays(iso, -offset)
}

/** The 7 consecutive dates starting at `start`. */
export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}
