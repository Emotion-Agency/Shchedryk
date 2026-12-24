import { describe, expect, it } from 'vitest'
import { pickNext } from '../engine/next.js'

const pick = ({
  now = -1,
  awake = [] as number[],
  touched = [] as number[],
  metres = [30, 20, 25],
}) =>
  pickNext({
    now,
    count: metres.length,
    isAwake: (i: number) => awake.includes(i),
    isTouched: (i: number) => touched.includes(i),
    metresTo: (i: number) => metres[i]!,
  })

describe('the next house', () => {
  it('is the closest dark one', () => {
    expect(pick({})).toBe(1)
  })

  it('stays the same until another one is clearly closer', () => {
    expect(pick({ now: 2 })).toBe(2)
    expect(pick({ now: 0 })).toBe(1)
  })

  it('skips the houses that are awake or about to wake', () => {
    expect(pick({ now: 1, awake: [1] })).toBe(2)
    expect(pick({ now: 1, awake: [1], touched: [2] })).toBe(0)
  })

  it('is still shown while the last houses are about to wake', () => {
    expect(pick({ now: 1, awake: [1], touched: [0, 2] })).toBe(0)
  })

  it('is absent once the whole village is awake', () => {
    expect(pick({ awake: [0, 1, 2] })).toBe(-1)
  })
})
