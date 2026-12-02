import { describe, expect, it } from 'vitest'
import { sequenceDates, sequenceTitles } from './sequence'

describe('sequenceTitles', () => {
  it('uses the default template {name}_{n} starting at 1', () => {
    expect(sequenceTitles({ name: 'A', count: 3 })).toEqual(['A_1', 'A_2', 'A_3'])
  })

  it('supports a custom start number and template', () => {
    expect(sequenceTitles({ name: 'ignored', count: 2, startNumber: 5, template: 'Chapter {n}' })).toEqual([
      'Chapter 5',
      'Chapter 6'
    ])
    expect(sequenceTitles({ name: 'Algo', count: 2, template: '{name} – Lecture {n}' })).toEqual([
      'Algo – Lecture 1',
      'Algo – Lecture 2'
    ])
  })

  it('zero-pads to at least two digits, or the width of the largest number', () => {
    expect(sequenceTitles({ name: 'A', count: 3, zeroPad: true })).toEqual(['A_01', 'A_02', 'A_03'])
    expect(sequenceTitles({ name: 'A', count: 3, startNumber: 99, zeroPad: true })).toEqual([
      'A_099',
      'A_100',
      'A_101'
    ])
    expect(sequenceTitles({ name: 'A', count: 2, startNumber: 0, zeroPad: true })).toEqual(['A_00', 'A_01'])
  })

  it('replaces every placeholder occurrence and trims the name', () => {
    expect(sequenceTitles({ name: ' B ', count: 1, template: '{name}{n}/{n}' })).toEqual(['B1/1'])
  })

  it('validates input', () => {
    expect(() => sequenceTitles({ name: 'A', count: 0 })).toThrow(/Count/)
    expect(() => sequenceTitles({ name: 'A', count: 501 })).toThrow(/Count/)
    expect(() => sequenceTitles({ name: 'A', count: 1.5 })).toThrow(/Count/)
    expect(() => sequenceTitles({ name: 'A', count: 2, startNumber: -1 })).toThrow(/Start number/)
    expect(() => sequenceTitles({ name: 'A', count: 2, template: 'Chapter' })).toThrow(/\{n\}/)
    expect(() => sequenceTitles({ name: ' ', count: 2 })).toThrow(/Base name/)
    expect(sequenceTitles({ name: '', count: 1, template: 'Chapter {n}' })).toEqual(['Chapter 1'])
  })
})

describe('sequenceDates', () => {
  it('steps by N calendar days, across months and years', () => {
    expect(sequenceDates({ startDate: '2026-12-30', everyDays: 1, skipWeekends: false }, 4)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02'
    ])
    expect(sequenceDates({ startDate: '2026-11-28', everyDays: 3, skipWeekends: false }, 3)).toEqual([
      '2026-11-28',
      '2026-12-01',
      '2026-12-04'
    ])
  })

  it('skips weekends, counting weekdays only', () => {
    // 2026-12-03 is a Thursday.
    expect(sequenceDates({ startDate: '2026-12-03', everyDays: 1, skipWeekends: true }, 4)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-07',
      '2026-12-08'
    ])
    // Every 2 weekdays from Monday: Mon, Wed, Fri, Tue, Thu.
    expect(sequenceDates({ startDate: '2026-11-30', everyDays: 2, skipWeekends: true }, 5)).toEqual([
      '2026-11-30',
      '2026-12-02',
      '2026-12-04',
      '2026-12-08',
      '2026-12-10'
    ])
  })

  it('moves a weekend start to Monday when skipping weekends', () => {
    expect(sequenceDates({ startDate: '2026-12-05', everyDays: 1, skipWeekends: true }, 2)).toEqual([
      '2026-12-07',
      '2026-12-08'
    ])
    expect(sequenceDates({ startDate: '2026-12-05', everyDays: 1, skipWeekends: false }, 1)).toEqual([
      '2026-12-05'
    ])
  })

  it('validates the interval', () => {
    expect(() => sequenceDates({ startDate: '2026-12-01', everyDays: 0, skipWeekends: false }, 2)).toThrow()
  })
})
