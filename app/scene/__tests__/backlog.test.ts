import { describe, expect, it } from 'vitest'
import { createBacklog } from '../backlog'

const TICK_MS = 1000 / 60

type Card = { framesPerSecond: (inWork: number) => number }

const own: Card = { framesPerSecond: () => 45 }
const free: Card = { framesPerSecond: () => 120 }
const shared: Card = { framesPerSecond: inWork => Math.min(56, inWork * 14) }

const play = async (
  backlog: ReturnType<typeof createBacklog>,
  { framesPerSecond }: Card,
  seconds: number
) => {
  const working: (() => void)[] = []
  let progress = 0
  let drawn = 0
  let mostInWork = 0
  for (let tick = 1; tick < seconds * 60; tick++) {
    progress += working.length ? framesPerSecond(working.length) / 60 : 0
    for (; progress >= 1 && working.length; progress--) working.shift()?.()
    if (!working.length) progress = 0
    await Promise.resolve()
    const isLate = tick > seconds * 40
    if (backlog.mustWait(tick * TICK_MS) || working.length >= 8) continue
    backlog.add(new Promise<void>(done => working.push(done)), tick * TICK_MS)
    if (!isLate) continue
    drawn++
    mostInWork = Math.max(mostInWork, working.length)
  }
  return { mostInWork, framesPerSecond: drawn / (seconds / 3) }
}

describe('the backlog of the graphics card', () => {
  it('never waits while the card keeps up', async () => {
    const { framesPerSecond } = await play(createBacklog(), free, 30)
    expect(framesPerSecond).toBeGreaterThan(59)
  })

  it('stays short when the scene alone is too heavy', async () => {
    const { mostInWork, framesPerSecond } = await play(createBacklog(), own, 9)
    expect(mostInWork).toBeLessThanOrEqual(3)
    expect(framesPerSecond).toBeGreaterThan(42)
  })

  it('does not give frames away when another program shares the card', async () => {
    const { framesPerSecond } = await play(createBacklog(), shared, 60)
    expect(framesPerSecond).toBeGreaterThan(50)
  })

  it('goes on when the card never says that it has finished', () => {
    const backlog = createBacklog()
    const silence = new Promise<void>(() => {})
    const drawnAt: number[] = []
    for (let tick = 1; tick < 60 * 60; tick++) {
      const nowMs = tick * TICK_MS
      if (backlog.mustWait(nowMs)) continue
      backlog.add(silence, nowMs)
      drawnAt.push(nowMs)
    }
    const pauses = drawnAt.map((ms, i) => ms - (drawnAt[i - 1] ?? 0))
    expect(Math.max(...pauses)).toBeLessThan(1100)
    expect(drawnAt.at(-1)).toBeGreaterThan(58_000)
  })
})
