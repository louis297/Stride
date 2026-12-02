import type { RecurrenceRule } from '@shared/types'
import { formatMonthDay } from './date'

/** ISO weekday (1 = Monday) -> short label. */
export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

/** "Every day", "Mon, Wed, Fri", "Weekdays", "Every 3 days". */
export function describeRule(rule: RecurrenceRule): string {
  switch (rule.type) {
    case 'daily':
      return 'Every day'
    case 'weekly': {
      const key = rule.weekdays.join(',')
      if (key === '1,2,3,4,5,6,7') return 'Every day'
      if (key === '1,2,3,4,5') return 'Weekdays'
      if (key === '6,7') return 'Weekends'
      return rule.weekdays.map((d) => WEEKDAY_LABELS[d - 1]).join(', ')
    }
    case 'interval':
      return rule.every === 1 ? 'Every day' : rule.every === 2 ? 'Every other day' : `Every ${rule.every} days`
  }
}

/** Rule plus its date range, e.g. "Mon, Wed · from Dec 1 until Mar 1, 2027". */
export function describeRuleWithRange(rule: RecurrenceRule): string {
  const withYear = (iso: string) => `${formatMonthDay(iso)}, ${iso.slice(0, 4)}`
  const until = rule.end ? ` until ${withYear(rule.end)}` : ''
  return `${describeRule(rule)} · from ${withYear(rule.start)}${until}`
}
