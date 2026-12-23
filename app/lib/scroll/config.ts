import type { LenisOptions } from 'lenis'

export const FLING = {
  glideSeconds: 0.5,
  maxSpeed: 8000,
  trailMs: 100,
  restMs: 50,
}

const isSnapScroller = (node: HTMLElement) =>
  getComputedStyle(node).scrollSnapType !== 'none'

export const LENIS_OPTIONS: LenisOptions = {
  lerp: 0.08,
  wheelMultiplier: 1,
  syncTouch: true,
  syncTouchLerp: 1 / (60 * FLING.glideSeconds),
  touchInertiaExponent: 1,
  allowNestedScroll: 'smooth',
  prevent: isSnapScroller,
  anchors: true,
}

export const SCROLLBAR = {
  hideDelayMs: 1000,
  minThumbPx: 30,
}

export const REFRESH_DELAY_SECONDS = 0.2

export const JUMP_PX = 2

export const isScrollClass = (name: string) =>
  name === 'lenis' || name.startsWith('lenis-')
