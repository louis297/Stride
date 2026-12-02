import { describe, expect, it } from 'vitest'
import { QUADRANTS, quadrantFlags, quadrantOf } from './matrix'

describe('matrix quadrants', () => {
  it('classifies by urgent / important', () => {
    expect(quadrantOf({ urgent: true, important: true })).toBe('do')
    expect(quadrantOf({ urgent: false, important: true })).toBe('schedule')
    expect(quadrantOf({ urgent: true, important: false })).toBe('delegate')
    expect(quadrantOf({ urgent: false, important: false })).toBe('unclassified')
  })

  it('round-trips every quadrant through its flags', () => {
    for (const q of QUADRANTS) expect(quadrantOf(quadrantFlags(q))).toBe(q)
  })

  it('clears both flags for Unclassified', () => {
    expect(quadrantFlags('unclassified')).toEqual({ urgent: false, important: false })
  })
})
