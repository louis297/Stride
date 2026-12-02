import { describe, expect, it } from 'vitest'
import { applySubsetOrder } from './ordering'

describe('applySubsetOrder', () => {
  it('reorders the full list', () => {
    expect(applySubsetOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b'])
  })

  it('keeps non-moving items in place', () => {
    expect(applySubsetOrder(['a', 'x', 'b', 'y', 'c'], ['c', 'b', 'a'])).toEqual([
      'c', 'x', 'b', 'y', 'a'
    ])
  })

  it('ignores unknown ids', () => {
    expect(applySubsetOrder(['a', 'b'], ['b', 'zzz', 'a'])).toEqual(['b', 'a'])
  })

  it('rejects duplicates', () => {
    expect(() => applySubsetOrder(['a', 'b'], ['a', 'a'])).toThrow(/Duplicate/)
  })
})
