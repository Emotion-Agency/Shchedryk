import { createFrameClock } from '~/lib/frameClock'
import { gsap } from '~/lib/gsap'

export type Tick = (seconds: number, deltaMs: number) => void

type TickerTick = (
  tickerSeconds: number,
  tickerMs: number,
  frame: number
) => void

type Options = {
  first?: boolean
  last?: boolean
}

const readFrameMs = () => {
  const frameMs = document.timeline.currentTime
  return typeof frameMs === 'number' ? frameMs : performance.now()
}

const frameTime = createFrameClock(readFrameMs)

const lastTicks = new Set<Tick>()

const runLast: TickerTick = (_tickerSeconds, _tickerMs, frame) => {
  const { seconds, deltaMs } = frameTime(frame)
  queueMicrotask(() => lastTicks.forEach(tick => tick(seconds, deltaMs)))
}

const keepLastAtTheEnd = () => {
  gsap.ticker.remove(runLast)
  if (lastTicks.size) gsap.ticker.add(runLast)
}

export const onTick = (
  tick: Tick,
  { first = false, last = false }: Options = {}
) => {
  if (last) {
    lastTicks.add(tick)
    keepLastAtTheEnd()
    return () => {
      lastTicks.delete(tick)
      keepLastAtTheEnd()
    }
  }

  const onFrame: TickerTick = (_tickerSeconds, _tickerMs, frame) => {
    const { seconds, deltaMs } = frameTime(frame)
    tick(seconds, deltaMs)
  }
  gsap.ticker.add(onFrame, false, first)
  keepLastAtTheEnd()
  return () => gsap.ticker.remove(onFrame)
}
