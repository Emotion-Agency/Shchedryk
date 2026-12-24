import { describe, expect, it } from 'vitest'
import { placeSign, projectPoint } from '../signpost'

const WIDTH = 1440
const HEIGHT = 900

describe('the signpost', () => {
  it('stands over a point on the screen, its arrow down', () => {
    const sign = placeSign({ x: 0, y: 0, isBehind: false }, WIDTH, HEIGHT)
    expect(sign).toEqual({ x: 720, y: 424, turn: 0 })
  })

  it('stays inside the screen and points outwards', () => {
    const sign = placeSign({ x: 3, y: 0, isBehind: false }, WIDTH, HEIGHT)
    expect(sign.x).toBe(WIDTH - 112)
    expect(sign.turn).toBeCloseTo(-Math.PI / 2, 1)
  })

  it('goes to the lower edge for a point behind the camera', () => {
    const sign = placeSign({ x: 0, y: 0, isBehind: true }, WIDTH, HEIGHT)
    expect(sign.y).toBe(HEIGHT - 150)
  })
})

describe('a point of the scene on the screen', () => {
  const W_IS_MINUS_Z = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0]

  it('is divided by its depth, y down', () => {
    const point = projectPoint(W_IS_MINUS_Z, [2, 4, -8])
    expect(point).toEqual({ x: 0.25, y: -0.5, isBehind: false })
  })

  it('knows that it is behind', () => {
    expect(projectPoint(W_IS_MINUS_Z, [2, 4, 8]).isBehind).toBe(true)
  })
})
