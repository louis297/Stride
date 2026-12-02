// Progress records (design 6): pure helpers shared by main and renderer.
import { addDays } from './dates'
import { occursOn } from './recurrence'
import type { ProgressLog, RecurrenceRule } from './types'

type LogAmount = Pick<ProgressLog, 'date' | 'amount'>

/** Progress = sum of all amounts; check-ins (amount null) count as 0. */
export function progressTotal(logs: readonly Pick<ProgressLog, 'amount'>[]): number {
  return logs.reduce((sum, l) => sum + (l.amount ?? 0), 0)
}

/** Records of one day, summed (design 3.4: several logs per day are shown as one). */
export interface DayTotal {
  date: string
  /** Sum of amounts, or null if the day only has check-ins. */
  amount: number | null
  logCount: number
}

/** Per-day totals, newest day first. */
export function dailyTotals(logs: readonly LogAmount[]): DayTotal[] {
  const byDate = new Map<string, DayTotal>()
  for (const { date, amount } of logs) {
    const day = byDate.get(date) ?? { date, amount: null, logCount: 0 }
    day.logCount++
    if (amount != null) day.amount = (day.amount ?? 0) + amount
    byDate.set(date, day)
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))
}

/** Whether a write moved the total from below the target to at or above it. */
export function crossesTarget(before: number, after: number, target: number | null): boolean {
  return target != null && before < target && after >= target
}

/** Days looked back on for the pace estimate (design 6). */
export const ESTIMATE_WINDOW_DAYS = 14
/** Fewer recorded days than this in the window = not enough data. */
export const ESTIMATE_MIN_DAYS = 2
/** Give up projecting beyond this many days. */
const ESTIMATE_HORIZON_DAYS = 5 * 366

/**
 * Estimated completion date (design 6), or null when it cannot be shown.
 *
 * Pace = average amount per *recorded* day over the last 14 days (today
 * included); at least two recorded days are needed. The remaining amount is
 * then projected onto upcoming working days at that pace: every day for a
 * normal task, the rule's days for a recurring one. Projection starts today
 * unless today already has an amount, in which case it starts tomorrow.
 */
export function estimateCompletion(opts: {
  logs: readonly LogAmount[]
  target: number | null
  today: string
  rule?: RecurrenceRule | null
}): string | null {
  const { logs, target, today, rule } = opts
  if (target == null) return null
  const remaining = target - progressTotal(logs)
  if (remaining <= 0) return null

  const windowStart = addDays(today, -(ESTIMATE_WINDOW_DAYS - 1))
  const recent = dailyTotals(logs.filter((l) => l.date >= windowStart && l.date <= today)).filter(
    (d) => d.amount != null && d.amount > 0
  )
  if (recent.length < ESTIMATE_MIN_DAYS) return null
  const pace = recent.reduce((s, d) => s + d.amount!, 0) / recent.length
  // Round away float noise (e.g. 0.1 + 0.2) before taking the ceiling.
  const daysNeeded = Math.ceil(Number((remaining / pace).toFixed(9)))

  const loggedToday = recent.some((d) => d.date === today)
  let day = loggedToday ? addDays(today, 1) : today
  let counted = 0
  for (let i = 0; i < ESTIMATE_HORIZON_DAYS; i++, day = addDays(day, 1)) {
    if (rule && !occursOn(rule, day)) {
      if (rule.end != null && day > rule.end) return null // the rule ends first
      continue
    }
    if (++counted === daysNeeded) return day
  }
  return null
}
