import { clamp } from '~/lib/math'

export type ScreenPoint = { x: number; y: number; isBehind: boolean }

const MARGIN = { side: 112, top: 86, bottom: 150 }
const LIFT_PX = 26
const OUTSIDE_PX = 8

export const projectPoint = (
  viewProj: ArrayLike<number>,
  [x, y, z]: number[]
): ScreenPoint => {
  const row = (r: number) =>
    viewProj[r] * x +
    viewProj[4 + r] * y +
    viewProj[8 + r] * z +
    viewProj[12 + r]
  const depth = row(3)
  const scale = 1 / Math.max(0.01, Math.abs(depth))
  return { x: row(0) * scale, y: -row(1) * scale, isBehind: depth < 0 }
}

export const placeSign = (
  point: ScreenPoint,
  width: number,
  height: number
) => {
  const shownX = (point.x * 0.5 + 0.5) * width
  const targetX = point.isBehind ? width - shownX : shownX
  const targetY = point.isBehind ? height : (point.y * 0.5 + 0.5) * height

  const x = clamp(targetX, MARGIN.side, width - MARGIN.side)
  const y = clamp(targetY - LIFT_PX, MARGIN.top, height - MARGIN.bottom)
  const isOutside = Math.hypot(x - targetX, y - targetY + LIFT_PX) > OUTSIDE_PX
  const turn = isOutside
    ? Math.atan2(targetY - y, targetX - x) - Math.PI / 2
    : 0

  return { x, y, turn }
}
