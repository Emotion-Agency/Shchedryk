import { newYearLine, nextNewYear } from '~/lib/newYear'

const CHECK_MS = 200
const COUNTDOWN_SECONDS = 10

type Options = {
  isCounting: () => boolean
  onSecond: () => void
  onMidnight: () => void
}

export const useNewYear = ({ isCounting, onSecond, onMidnight }: Options) => {
  const line = shallowRef('')
  const countdown = shallowRef('')
  let midnight = nextNewYear(new Date())

  const count = (secondsLeft: number) => {
    const isNear = secondsLeft > 0 && secondsLeft <= COUNTDOWN_SECONDS
    const text = isNear && isCounting() ? String(Math.ceil(secondsLeft)) : ''
    if (text === countdown.value) return
    countdown.value = text
    if (text) onSecond()
  }

  const check = () => {
    const now = new Date()
    const secondsLeft = (midnight.getTime() - now.getTime()) / 1000
    line.value = newYearLine(now, midnight)
    count(secondsLeft)
    if (secondsLeft > 0) return
    midnight = nextNewYear(now)
    if (isCounting()) onMidnight()
  }

  onMounted(check)
  useIntervalFn(check, CHECK_MS)

  return { line, countdown }
}
