import { describe, expect, it } from 'vitest'
import { crossesTarget, dailyTotals, estimateCompletion, progressTotal } from './progress'

const log = (date: string, amount: number | null) => ({ date, amount })
const today = '2026-12-02' // a Wednesday

describe('progressTotal / dailyTotals', () => {
  it('sums amounts; check-ins count as zero', () => {
    expect(progressTotal([])).toBe(0)
    expect(progressTotal([log('2026-12-01', 10), log('2026-12-01', null), log('2026-12-02', 5)])).toBe(15)
  })

  it('groups by day, newest first; check-in-only days have a null amount', () => {
    expect(
      dailyTotals([log('2026-12-01', 10), log('2026-12-02', null), log('2026-12-01', 5), log('2026-12-01', null)])
    ).toEqual([
      { date: '2026-12-02', amount: null, logCount: 1 },
      { date: '2026-12-01', amount: 15, logCount: 3 }
    ])
  })
})

describe('crossesTarget', () => {
  it('is true only when the write reaches the target from below', () => {
    expect(crossesTarget(90, 100, 100)).toBe(true)
    expect(crossesTarget(90, 120, 100)).toBe(true)
    expect(crossesTarget(80, 90, 100)).toBe(false)
    expect(crossesTarget(100, 110, 100)).toBe(false)
    expect(crossesTarget(90, 100, null)).toBe(false)
  })
})

describe('estimateCompletion', () => {
  it('needs a target, remaining work, and at least two recorded days in the last 14', () => {
    const logs = [log('2026-11-30', 10), log('2026-12-01', 10)]
    expect(estimateCompletion({ logs, target: null, today })).toBeNull()
    expect(estimateCompletion({ logs, target: 20, today })).toBeNull() // reached
    expect(estimateCompletion({ logs: [log('2026-12-01', 10)], target: 100, today })).toBeNull()
    // Older than the 14-day window (today - 13 = 2026-11-19).
    expect(estimateCompletion({ logs: [log('2026-11-18', 10), log('2026-12-01', 10)], target: 100, today })).toBeNull()
    // Check-ins don't count as recorded amounts.
    expect(estimateCompletion({ logs: [log('2026-11-30', null), log('2026-12-01', 10)], target: 100, today })).toBeNull()
  })

  it('averages over recorded days only and projects every day, starting today', () => {
    // 2 recorded days, 30 in total: pace 15/day. Remaining 100 - 30 - 5 (old) = 65 -> 5 days.
    const logs = [log('2026-11-01', 5), log('2026-11-20', 10), log('2026-12-01', 20)]
    expect(estimateCompletion({ logs, target: 65, today })).toBe('2026-12-03') // 30 left: 2 days
    expect(estimateCompletion({ logs, target: 100, today })).toBe('2026-12-06') // 65 left: 5 days
  })

  it('starts tomorrow when today already has an amount', () => {
    const logs = [log('2026-12-01', 10), log('2026-12-02', 10)]
    expect(estimateCompletion({ logs, target: 30, today })).toBe('2026-12-03')
    expect(estimateCompletion({ logs, target: 21, today })).toBe('2026-12-03')
  })

  it('several logs on one day count as one recorded day', () => {
    const logs = [log('2026-12-01', 5), log('2026-12-01', 5), log('2026-11-30', 10)]
    // pace 10/day, 20 left -> today and tomorrow
    expect(estimateCompletion({ logs, target: 40, today })).toBe('2026-12-03')
  })

  it("projects onto a recurring task's rule days only", () => {
    const rule = { type: 'weekly' as const, weekdays: [1, 3, 5], start: '2026-11-01' }
    const logs = [log('2026-11-27', 10), log('2026-11-30', 10)]
    // 30 left at 10/day = 3 rule days: Wed 12-02 (today), Fri 12-04, Mon 12-07.
    expect(estimateCompletion({ logs, target: 50, today, rule })).toBe('2026-12-07')
  })

  it('returns null when the rule ends before the target is reached', () => {
    const rule = { type: 'daily' as const, start: '2026-11-01', end: '2026-12-03' }
    const logs = [log('2026-11-30', 10), log('2026-12-01', 10)]
    expect(estimateCompletion({ logs, target: 40, today, rule })).toBe('2026-12-03')
    expect(estimateCompletion({ logs, target: 50, today, rule })).toBeNull()
  })

  it('handles fractional amounts without float drift', () => {
    const logs = [log('2026-11-30', 0.1), log('2026-12-01', 0.2)]
    // pace 0.15, remaining 0.3 -> exactly 2 days
    expect(estimateCompletion({ logs, target: 0.6, today })).toBe('2026-12-03')
  })
})
