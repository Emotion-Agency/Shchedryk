import { describe, expect, it } from 'vitest'
import { createSharpness } from '../sharpness'

const play = (
  sharpness: ReturnType<typeof createSharpness>,
  frameMs: number,
  frames: number
) => {
  for (let i = 0; i < frames; i++) sharpness.measure(frameMs)
  return sharpness.quality
}

describe('the sharpness of the scene', () => {
  it('stays full while frames come in time', () => {
    expect(play(createSharpness(), 16.7, 2000)).toBe(1)
  })

  it('drops on a slow GPU, never below half', () => {
    const sharpness = createSharpness()
    expect(play(sharpness, 28, 100)).toBeLessThan(1)
    expect(play(sharpness, 28, 5000)).toBe(0.5)
  })

  it('stays full when the browser itself holds 30 frames a second', () => {
    expect(play(createSharpness(), 33.3, 5000)).toBe(1)
  })

  it('climbs back once the GPU is free', () => {
    const sharpness = createSharpness()
    const dropped = play(sharpness, 28, 200)
    expect(play(sharpness, 16.7, 1600)).toBeGreaterThan(dropped)
  })
})
