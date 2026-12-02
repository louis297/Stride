import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, isoWeekday, startOfWeek, toIsoDate, weekDates } from './dates'

describe('date helpers', () => {
  it('formats local dates', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('adds days across month, year and leap-day boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-03-28', 7)).toBe('2026-04-04') // spans a DST change in many zones
  })

  it('counts days between dates', () => {
    expect(daysBetween('2026-12-01', '2026-12-08')).toBe(7)
    expect(daysBetween('2026-12-08', '2026-12-01')).toBe(-7)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('computes ISO weekdays', () => {
    expect(isoWeekday('2026-11-30')).toBe(1) // Monday
    expect(isoWeekday('2026-12-06')).toBe(7) // Sunday
  })

  it('finds the start of the week', () => {
    expect(startOfWeek('2026-12-02')).toBe('2026-11-30')
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30')
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30')
    expect(startOfWeek('2026-12-02', 7)).toBe('2026-11-29')
    expect(startOfWeek('2026-12-06', 7)).toBe('2026-12-06')
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28')
  })

  it('lists the dates of a week', () => {
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03'
    ])
  })
})
