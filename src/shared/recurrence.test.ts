import { describe, expect, it } from 'vitest'
import { normalizeRule, occurrencesBetween, occursOn, recurringDayState } from './recurrence'
import type { RecurrenceRule } from './types'

const daily: RecurrenceRule = { type: 'daily', start: '2026-12-01' }
const monWedFri: RecurrenceRule = { type: 'weekly', weekdays: [1, 3, 5], start: '2026-11-01' }
const every3: RecurrenceRule = { type: 'interval', every: 3, start: '2026-12-30' }

describe('occursOn', () => {
  it('daily: every day from start on', () => {
    expect(occursOn(daily, '2026-11-30')).toBe(false)
    expect(occursOn(daily, '2026-12-01')).toBe(true)
    expect(occursOn(daily, '2027-06-15')).toBe(true)
  })

  it('weekly: only on the listed ISO weekdays (1 = Monday)', () => {
    // 2026-11-30 is a Monday.
    expect(occursOn(monWedFri, '2026-11-30')).toBe(true)
    expect(occursOn(monWedFri, '2026-12-01')).toBe(false)
    expect(occursOn(monWedFri, '2026-12-02')).toBe(true)
    expect(occursOn(monWedFri, '2026-12-04')).toBe(true)
    expect(occursOn(monWedFri, '2026-12-05')).toBe(false)
    expect(occursOn(monWedFri, '2026-12-06')).toBe(false)
    const sunday: RecurrenceRule = { type: 'weekly', weekdays: [7], start: '2026-01-01' }
    expect(occursOn(sunday, '2026-12-06')).toBe(true)
    expect(occursOn(sunday, '2026-12-07')).toBe(false)
  })

  it('weekly: respects start even when the weekday matches', () => {
    const rule: RecurrenceRule = { type: 'weekly', weekdays: [1], start: '2026-12-01' }
    expect(occursOn(rule, '2026-11-30')).toBe(false) // Monday before start
    expect(occursOn(rule, '2026-12-07')).toBe(true)
  })

  it('interval: counted from the start date, across a year boundary', () => {
    expect(occursOn(every3, '2026-12-29')).toBe(false)
    expect(occursOn(every3, '2026-12-30')).toBe(true)
    expect(occursOn(every3, '2026-12-31')).toBe(false)
    expect(occursOn(every3, '2027-01-01')).toBe(false)
    expect(occursOn(every3, '2027-01-02')).toBe(true)
    expect(occursOn(every3, '2027-01-05')).toBe(true)
  })

  it('interval: crosses month ends of different lengths and leap days', () => {
    const rule: RecurrenceRule = { type: 'interval', every: 2, start: '2028-02-27' }
    expect(occursOn(rule, '2028-02-29')).toBe(true) // leap day
    expect(occursOn(rule, '2028-03-01')).toBe(false)
    expect(occursOn(rule, '2028-03-02')).toBe(true)
    const monthly31: RecurrenceRule = { type: 'interval', every: 31, start: '2026-01-31' }
    expect(occursOn(monthly31, '2026-03-03')).toBe(true)
  })

  it('interval of 1 behaves like daily', () => {
    const rule: RecurrenceRule = { type: 'interval', every: 1, start: '2026-12-01' }
    expect(occurrencesBetween(rule, '2026-11-29', '2026-12-03')).toEqual(
      occurrencesBetween({ ...daily }, '2026-11-29', '2026-12-03')
    )
  })

  it('start and end are inclusive', () => {
    const rule: RecurrenceRule = { type: 'daily', start: '2026-12-01', end: '2026-12-03' }
    expect(occursOn(rule, '2026-11-30')).toBe(false)
    expect(occursOn(rule, '2026-12-01')).toBe(true)
    expect(occursOn(rule, '2026-12-03')).toBe(true)
    expect(occursOn(rule, '2026-12-04')).toBe(false)
  })

  it('a single-day rule (start = end)', () => {
    const rule: RecurrenceRule = { type: 'interval', every: 5, start: '2026-12-10', end: '2026-12-10' }
    expect(occurrencesBetween(rule, '2026-12-01', '2026-12-31')).toEqual(['2026-12-10'])
  })
})

describe('occurrencesBetween', () => {
  it('daily across a month and a year boundary', () => {
    expect(occurrencesBetween({ type: 'daily', start: '2026-01-01' }, '2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02'
    ])
    expect(occurrencesBetween({ type: 'daily', start: '2026-01-01' }, '2026-02-27', '2026-03-01')).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01'
    ])
  })

  it('weekly within one week (Mon–Sun)', () => {
    expect(occurrencesBetween(monWedFri, '2026-11-30', '2026-12-06')).toEqual([
      '2026-11-30',
      '2026-12-02',
      '2026-12-04'
    ])
  })

  it('weekly across a year boundary', () => {
    const rule: RecurrenceRule = { type: 'weekly', weekdays: [5, 6], start: '2026-01-01' }
    // 2027-01-01 is a Friday.
    expect(occurrencesBetween(rule, '2026-12-28', '2027-01-03')).toEqual(['2027-01-01', '2027-01-02'])
  })

  it('interval: range starting before, at, and between occurrences', () => {
    expect(occurrencesBetween(every3, '2026-12-01', '2027-01-10')).toEqual([
      '2026-12-30',
      '2027-01-02',
      '2027-01-05',
      '2027-01-08'
    ])
    expect(occurrencesBetween(every3, '2027-01-02', '2027-01-05')).toEqual(['2027-01-02', '2027-01-05'])
    expect(occurrencesBetween(every3, '2027-01-03', '2027-01-07')).toEqual(['2027-01-05'])
    expect(occurrencesBetween(every3, '2027-01-03', '2027-01-04')).toEqual([])
  })

  it('agrees with occursOn day by day', () => {
    const rules: RecurrenceRule[] = [
      daily,
      monWedFri,
      every3,
      { type: 'interval', every: 7, start: '2026-02-03', end: '2027-02-10' },
      { type: 'weekly', weekdays: [2, 7], start: '2026-12-15', end: '2027-01-20' }
    ]
    for (const rule of rules) {
      const expected: string[] = []
      for (let i = 0; i < 120; i++) {
        const d = new Date(Date.UTC(2026, 10, 15 + i)).toISOString().slice(0, 10)
        if (occursOn(rule, d)) expected.push(d)
      }
      // 120 days: 2026-11-15 ... 2027-03-14
      expect(occurrencesBetween(rule, '2026-11-15', '2027-03-14')).toEqual(expected)
    }
  })

  it('clips to start and end; empty when the range is outside', () => {
    const rule: RecurrenceRule = { type: 'daily', start: '2026-12-05', end: '2026-12-07' }
    expect(occurrencesBetween(rule, '2026-12-01', '2026-12-31')).toEqual([
      '2026-12-05',
      '2026-12-06',
      '2026-12-07'
    ])
    expect(occurrencesBetween(rule, '2026-12-08', '2026-12-31')).toEqual([])
    expect(occurrencesBetween(rule, '2026-11-01', '2026-12-04')).toEqual([])
    expect(occurrencesBetween(rule, '2026-12-10', '2026-12-01')).toEqual([])
  })
})

describe('normalizeRule', () => {
  it('accepts valid rules, sorting and de-duplicating weekdays and dropping unknown fields', () => {
    expect(normalizeRule({ type: 'daily', start: '2026-12-01', extra: 1 })).toEqual(daily)
    expect(normalizeRule({ type: 'weekly', weekdays: [5, 1, 3, 1], start: '2026-11-01' })).toEqual(monWedFri)
    expect(normalizeRule({ type: 'interval', every: 3, start: '2026-12-30', end: '2027-01-30' })).toEqual({
      ...every3,
      end: '2027-01-30'
    })
    expect(normalizeRule({ type: 'daily', start: '2026-12-01', end: null })).toEqual(daily)
    expect(normalizeRule({ type: 'daily', start: '2026-12-01', end: '2026-12-01' })).toEqual({
      ...daily,
      end: '2026-12-01'
    })
  })

  it('rejects invalid rules', () => {
    expect(() => normalizeRule(null)).toThrow()
    expect(() => normalizeRule({ type: 'daily' })).toThrow(/start/)
    expect(() => normalizeRule({ type: 'daily', start: '2026-13-01' })).toThrow(/start/)
    expect(() => normalizeRule({ type: 'daily', start: '2026-12-02', end: '2026-12-01' })).toThrow(/before/)
    expect(() => normalizeRule({ type: 'weekly', weekdays: [], start: '2026-12-01' })).toThrow(/weekday/)
    expect(() => normalizeRule({ type: 'weekly', weekdays: [0], start: '2026-12-01' })).toThrow(/weekday/)
    expect(() => normalizeRule({ type: 'weekly', weekdays: [8], start: '2026-12-01' })).toThrow(/weekday/)
    expect(() => normalizeRule({ type: 'interval', every: 0, start: '2026-12-01' })).toThrow(/interval/)
    expect(() => normalizeRule({ type: 'interval', every: 1.5, start: '2026-12-01' })).toThrow(/interval/)
    expect(() => normalizeRule({ type: 'monthly', start: '2026-12-01' })).toThrow(/type/)
  })
})

describe('recurringDayState', () => {
  const today = '2026-12-02'
  it('recorded days are done, wherever they are', () => {
    expect(recurringDayState('2026-12-01', today, 1)).toBe('done')
    expect(recurringDayState(today, today, 2)).toBe('done')
  })
  it('past days without a record are skipped, today is open, future is upcoming', () => {
    expect(recurringDayState('2026-12-01', today, 0)).toBe('skipped')
    expect(recurringDayState(today, today, 0)).toBe('open')
    expect(recurringDayState('2026-12-03', today, 0)).toBe('upcoming')
  })
})
