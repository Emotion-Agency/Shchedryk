import { describe, expect, it } from 'vitest'
import { createFrameClock } from '../frameClock'

const clockOf = (...readings: number[]) => {
  let index = 0
  let reads = 0
  const frameTime = createFrameClock(() => {
    reads++
    return readings[Math.min(index++, readings.length - 1)]!
  })
  return { frameTime, reads: () => reads }
}

describe('the frame clock', () => {
  it('is the time of the frame, to the fraction of a millisecond', () => {
    const { frameTime } = clockOf(1000, 1016.667, 1033.334)
    frameTime(1)
    expect(frameTime(2).deltaMs).toBeCloseTo(16.667, 6)
    const { seconds, deltaMs } = frameTime(3)
    expect(deltaMs).toBeCloseTo(16.667, 6)
    expect(seconds).toBeCloseTo(1.033334, 9)
  })

  it('starts with no step', () => {
    const { frameTime } = clockOf(5000)
    expect(frameTime(1)).toEqual({ seconds: 5, deltaMs: 0 })
  })

  it('is read once a frame, however many ticks the frame has', () => {
    const { frameTime, reads } = clockOf(1000, 1016.667, 1040)
    frameTime(1)
    frameTime(2)
    expect(frameTime(2).deltaMs).toBeCloseTo(16.667, 6)
    expect(reads()).toBe(2)
  })

  it('never goes back', () => {
    const { frameTime } = clockOf(1016.667, 1010, 1033.334)
    frameTime(1)
    const { seconds, deltaMs } = frameTime(2)
    expect(seconds).toBeCloseTo(1.016667, 9)
    expect(deltaMs).toBe(0)
    expect(frameTime(3).deltaMs).toBeCloseTo(16.667, 6)
  })
})
