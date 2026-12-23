import { describe, expect, it } from 'vitest'
import { mix, percentile } from '../math'

describe('percentile', () => {
  const values = Array.from({ length: 100 }, (_, index) => 100 - index)

  it('finds the value under which the share lies', () => {
    expect(percentile(values, 0.95)).toBe(96)
    expect(percentile(values, 0)).toBe(1)
    expect(percentile(values, 1)).toBe(100)
  })

  it('is zero for no values', () => {
    expect(percentile([], 0.95)).toBe(0)
  })
})

describe('mix', () => {
  it('goes from the first value to the second as the share grows', () => {
    expect(mix(10, 20, 0)).toBe(10)
    expect(mix(10, 20, 0.25)).toBe(12.5)
    expect(mix(10, 20, 1)).toBe(20)
  })
})
