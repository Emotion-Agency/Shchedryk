export type FrameTime = { seconds: number; deltaMs: number }

export const createFrameClock = (readFrameMs: () => number) => {
  let frame = Number.NaN
  let lastMs = Number.NaN
  const time: FrameTime = { seconds: 0, deltaMs: 0 }
  return (tickerFrame: number): FrameTime => {
    if (tickerFrame === frame) return time
    frame = tickerFrame
    const isFirst = Number.isNaN(lastMs)
    const atMs = isFirst ? readFrameMs() : Math.max(readFrameMs(), lastMs)
    time.deltaMs = isFirst ? 0 : atMs - lastMs
    time.seconds = atMs / 1000
    lastMs = atMs
    return time
  }
}
