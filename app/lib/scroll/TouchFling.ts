import type Lenis from 'lenis'
import type { VirtualScrollData } from 'lenis'
import { clamp } from '~/lib/math'
import { FLING } from './config'

export type FingerSample = { y: number; time: number }

export const flickSpeed = (
  trail: readonly FingerSample[],
  liftedAt: number
) => {
  const first = trail[0]
  const last = trail.at(-1)
  if (!first || !last) return 0

  const elapsed = last.time - first.time
  const rested = liftedAt - last.time >= FLING.restMs
  if (elapsed <= 0 || rested) return 0

  const speed = ((first.y - last.y) / elapsed) * 1000
  return clamp(speed, -FLING.maxSpeed, FLING.maxSpeed)
}

export class TouchFling {
  private trail: FingerSample[] = []
  private lastMove: TouchEvent | null = null

  handle(lenis: Lenis, data: VirtualScrollData) {
    const { event } = data
    if (event.type === 'touchstart') this.forget()

    if (this.belongsToBrowser(event)) {
      this.forget()
      return false
    }
    if (!('touches' in event)) return true

    this.follow(event)
    if (event.type === 'touchend') this.release(lenis, data)
    return true
  }

  private belongsToBrowser(event: TouchEvent | WheelEvent) {
    const isPinching = 'touches' in event && event.touches.length > 1
    const isZoomedIn = (window.visualViewport?.scale ?? 1) > 1
    return isPinching || isZoomedIn
  }

  private follow(event: TouchEvent) {
    const finger = event.touches[0]
    if (!finger) return

    if (event.type === 'touchmove') this.lastMove = event
    this.trail.push({ y: finger.clientY, time: event.timeStamp })
    while (
      this.trail.length > 2 &&
      event.timeStamp - this.trail[0].time > FLING.trailMs
    ) {
      this.trail.shift()
    }
  }

  private release(lenis: Lenis, data: VirtualScrollData) {
    const pageTookMove = this.lastMove?.defaultPrevented
    const speed = pageTookMove
      ? flickSpeed(this.trail, data.event.timeStamp)
      : 0

    data.deltaY = Math.sign(speed)
    if (speed) lenis.velocity = Math.abs(speed) * FLING.glideSeconds
  }

  private forget() {
    this.trail = []
    this.lastMove = null
  }
}
