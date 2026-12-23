const UNLIMITED = Number.POSITIVE_INFINITY
const SHORT_LIMIT = 3
const TRIAL_LIMIT = 2
const PILE_FRAMES = 4
const SETTLE_FRAMES = 5
const MEASURED_FRAMES = 20
const SAME_RATE = 0.78
const REST_WINDOWS = 16
const LONGEST_REST_WINDOWS = 256

export const createBacklog = () => {
  let framesInWork = 0
  let limit = UNLIMITED
  let isTrial = false
  let usualRate = 0
  let restWindows = 0
  let nextRestWindows = REST_WINDOWS

  let frames = 0
  let startMs = 0
  let fewestInWork = UNLIMITED
  let hasWaited = false

  const judgeTrial = (rate: number) => {
    const isWaitingFree = rate > usualRate * SAME_RATE
    limit = isWaitingFree ? SHORT_LIMIT : UNLIMITED
    if (isWaitingFree) nextRestWindows = REST_WINDOWS
    restWindows = nextRestWindows
    nextRestWindows = Math.min(nextRestWindows * 2, LONGEST_REST_WINDOWS)
  }

  const isTrialDue = (rate: number) => {
    const isRested = restWindows <= 0
    if (limit === UNLIMITED) return isRested && fewestInWork >= PILE_FRAMES
    return hasWaited && (isRested || rate < usualRate * SAME_RATE)
  }

  const closeWindow = (rate: number) => {
    if (isTrial) {
      judgeTrial(rate)
      isTrial = false
    } else {
      isTrial = isTrialDue(rate)
      restWindows--
      usualRate = rate
    }
    frames = 0
    fewestInWork = UNLIMITED
    hasWaited = false
  }

  const measure = (nowMs: number) => {
    frames++
    fewestInWork = Math.min(fewestInWork, framesInWork)
    if (frames === SETTLE_FRAMES) startMs = nowMs
    if (frames === SETTLE_FRAMES + MEASURED_FRAMES) {
      closeWindow(MEASURED_FRAMES / (nowMs - startMs))
    }
  }

  const finish = () => {
    framesInWork--
  }

  const add = (work: Promise<unknown>, nowMs: number) => {
    framesInWork++
    work.then(finish, finish)
    measure(nowMs)
  }

  const mustWait = () => {
    const isFull = framesInWork >= (isTrial ? TRIAL_LIMIT : limit)
    hasWaited ||= isFull
    return isFull
  }

  return { add, mustWait }
}
