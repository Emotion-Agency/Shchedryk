export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(Math.max(value, min), max)

export const mix = (from: number, to: number, share: number) =>
  from + (to - from) * share

export const percentile = (values: number[], share: number) => {
  const sorted = [...values].sort((first, second) => first - second)
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0
  )
}
