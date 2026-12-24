const CLEARLY_CLOSER = 0.72

export const pickNext = ({ now, count, isAwake, isTouched, metresTo }) => {
  const dark = Array.from({ length: count }, (_, i) => i).filter(
    i => !isAwake(i)
  )
  const open = dark.filter(i => !isTouched(i))
  if (!open.length) return dark[0] ?? -1

  const closest = open.reduce((a, b) => (metresTo(b) < metresTo(a) ? b : a))
  if (!open.includes(now)) return closest
  return metresTo(closest) < metresTo(now) * CLEARLY_CLOSER ? closest : now
}
