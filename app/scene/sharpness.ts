const LIMIT_MS = 21
const LIMIT_AT_30_FPS_MS = 43
const EVEN_60_FPS_MS = 20
const FRAME_AT_30_FPS_MS = 33.3
const SLOW_FRAMES = 45
const STEADY_FRAMES = 200
const LOWEST = 0.5
const DROP = 0.86
const CLIMB = 1.1
const FIRST_CLIMB_FRAMES = 1500
const LAST_CLIMB_FRAMES = 24_000

type Start = { quality: number; meanMs: number }

const isNear = (value: number, target: number, reach: number) =>
  Math.abs(value - target) < reach

export const createSharpness = () => {
  let quality = 1
  let slowFrames = 0
  let fastFrames = 0
  let meanMs = 16
  let limitMs = LIMIT_MS
  let beforeDrops: Start | null = null
  let climbAfterFrames = FIRST_CLIMB_FRAMES
  let hasClimbed = false

  const count = (frameMs: number) => {
    if (frameMs > limitMs) {
      slowFrames++
      fastFrames = 0
      return
    }
    slowFrames = Math.max(0, slowFrames - 0.5)
    fastFrames++
    if (fastFrames === STEADY_FRAMES) beforeDrops = null
  }

  const isHeldAt30ByBrowser = (start: Start) =>
    quality < start.quality * 0.7 &&
    isNear(meanMs, FRAME_AT_30_FPS_MS, 2) &&
    isNear(start.meanMs, FRAME_AT_30_FPS_MS, 3)

  const drop = () => {
    slowFrames = 0
    beforeDrops ??= { quality, meanMs }
    if (isHeldAt30ByBrowser(beforeDrops)) {
      quality = beforeDrops.quality
      limitMs = LIMIT_AT_30_FPS_MS
      beforeDrops = null
      return
    }
    if (hasClimbed) {
      climbAfterFrames = Math.min(climbAfterFrames * 2, LAST_CLIMB_FRAMES)
    }
    hasClimbed = false
    quality = Math.max(LOWEST, quality * DROP)
  }

  const climb = () => {
    quality = Math.min(1, quality * CLIMB)
    fastFrames = 0
    hasClimbed = true
  }

  const measure = (frameMs: number) => {
    const before = quality
    meanMs += Math.max(-1, Math.min(1, frameMs - meanMs))
    if (meanMs < EVEN_60_FPS_MS) limitMs = LIMIT_MS
    count(frameMs)
    if (slowFrames > SLOW_FRAMES && (quality > LOWEST || beforeDrops)) drop()
    if (fastFrames > climbAfterFrames && quality < 1) climb()
    return quality !== before
  }

  return {
    get quality() {
      return quality
    },
    measure,
  }
}
