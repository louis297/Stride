import { toIsoDate } from '@shared/dates'

export { toIsoDate }

export const todayIso = (): string => toIsoDate(new Date())

function toLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const fmt = (iso: string, options: Intl.DateTimeFormatOptions) =>
  toLocalDate(iso).toLocaleDateString('en-US', options)

/** Short label such as "Wed, Dec 2" for a "YYYY-MM-DD" date. */
export const formatDate = (iso: string): string =>
  fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' })

/** Long label such as "Wednesday, December 2". */
export const formatLongDate = (iso: string): string =>
  fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' })

/** "Mon" */
export const formatWeekday = (iso: string): string => fmt(iso, { weekday: 'short' })

/** "Dec 2" */
export const formatMonthDay = (iso: string): string => fmt(iso, { month: 'short', day: 'numeric' })

/** Range label such as "Nov 30 – Dec 6, 2026" or "Dec 28, 2026 – Jan 3, 2027". */
export function formatRange(from: string, to: string): string {
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  const start = sameYear ? formatMonthDay(from) : `${formatMonthDay(from)}, ${from.slice(0, 4)}`
  return `${start} – ${formatMonthDay(to)}, ${to.slice(0, 4)}`
}
