const MINUTE_MS = 60_000
const HOUR_MINUTES = 60
const DAY_MINUTES = 24 * HOUR_MINUTES
const GREETING_DAYS = 19

const plural = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? '' : 's'}`

export const nextNewYear = (now: Date) => new Date(now.getFullYear() + 1, 0, 1)

const timeBetween = (now: Date, date: Date) => {
  const leftMs = Math.max(0, date.getTime() - now.getTime())
  const seconds = Math.ceil(leftMs / 1000)
  if (seconds < 60) return plural(seconds, 'second')

  const minutes = Math.floor(leftMs / MINUTE_MS)
  const days = Math.floor(minutes / DAY_MINUTES)
  const hours = Math.floor(minutes / HOUR_MINUTES) % 24
  if (days) return `${plural(days, 'day')} and ${plural(hours, 'hour')}`

  const rest = plural(minutes % HOUR_MINUTES, 'minute')
  return hours ? `${plural(hours, 'hour')} and ${rest}` : rest
}

export const newYearLine = (now: Date, date: Date) => {
  const isJustBegun = now.getMonth() === 0 && now.getDate() <= GREETING_DAYS
  if (isJustBegun) return `Happy New Year ${now.getFullYear()}!`
  return `${timeBetween(now, date)} until the New Year`
}
