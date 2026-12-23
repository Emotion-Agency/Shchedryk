import type Lenis from 'lenis'
import type { VirtualScrollData } from 'lenis'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FLING, LENIS_OPTIONS } from '../scroll/config'
import { nearestShift } from '../scroll/revealFocus'
import { keptScroll, placeAfter, spanAt } from '../scroll/place'
import { flickSpeed, TouchFling } from '../scroll/TouchFling'
import { scrollAtPoint, scrollOfHeldThumb, thumbOf } from '../scroll/track'

describe('flickSpeed', () => {
  const swipeUp = [
    { y: 500, time: 0 },
    { y: 450, time: 25 },
    { y: 400, time: 50 },
  ]

  it('is the speed of the finger in px/s, down the page as plus', () => {
    expect(flickSpeed(swipeUp, 60)).toBe(2000)
  })

  it('does not depend on how often the screen reports the finger', () => {
    const twiceAsOften = [0, 12.5, 25, 37.5, 50].map(time => ({
      y: 500 - time * 2,
      time,
    }))
    expect(flickSpeed(twiceAsOften, 60)).toBe(flickSpeed(swipeUp, 60))
  })

  it('is zero when the finger rested before lifting', () => {
    expect(flickSpeed(swipeUp, 50 + FLING.restMs)).toBe(0)
  })

  it('is capped', () => {
    const wild = [
      { y: 900, time: 0 },
      { y: 0, time: 10 },
    ]
    expect(flickSpeed(wild, 12)).toBe(FLING.maxSpeed)
  })

  it('is zero without a trail', () => {
    expect(flickSpeed([], 10)).toBe(0)
    expect(flickSpeed([{ y: 1, time: 0 }], 10)).toBe(0)
  })
})

describe('TouchFling', () => {
  const visualViewport = { scale: 1 }
  beforeEach(() => {
    visualViewport.scale = 1
    vi.stubGlobal('window', { visualViewport })
  })

  const touch = (type: string, ys: number[], time: number, taken = true) =>
    ({
      deltaX: 0,
      deltaY: 1,
      event: {
        type,
        timeStamp: time,
        touches: ys.map(clientY => ({ clientY })),
        defaultPrevented: taken,
      },
    }) as unknown as VirtualScrollData

  const stillLenis = () => ({ velocity: 0 }) as Lenis

  const swipe = (lenis: Lenis, taken = true) => {
    const fling = new TouchFling()
    fling.handle(lenis, touch('touchstart', [500], 0))
    fling.handle(lenis, touch('touchmove', [400], 50, taken))
    const lift = touch('touchend', [], 60)
    return { isHandled: fling.handle(lenis, lift), lift }
  }

  it('flings the page on at the speed of the finger', () => {
    const lenis = stillLenis()
    const { isHandled, lift } = swipe(lenis)
    expect(isHandled).toBe(true)
    expect(lift.deltaY).toBe(1)
    expect(lenis.velocity).toBe(2000 * FLING.glideSeconds)
  })

  it('does not fling when a nested scroller took the move', () => {
    const lenis = stillLenis()
    const { lift } = swipe(lenis, false)
    expect(lift.deltaY).toBe(0)
    expect(lenis.velocity).toBe(0)
  })

  it('leaves pinching and a zoomed page to the browser', () => {
    const fling = new TouchFling()
    const pinch = touch('touchmove', [100, 300], 10)
    expect(fling.handle(stillLenis(), pinch)).toBe(false)

    visualViewport.scale = 2
    expect(swipe(stillLenis()).isHandled).toBe(false)
  })

  it('takes the wheel, except on a zoomed page', () => {
    const wheel = {
      deltaX: 0,
      deltaY: 100,
      event: { type: 'wheel' },
    } as unknown as VirtualScrollData
    expect(new TouchFling().handle(stillLenis(), wheel)).toBe(true)

    visualViewport.scale = 2
    expect(new TouchFling().handle(stillLenis(), wheel)).toBe(false)
  })
})

describe('thumbOf', () => {
  it('is as long as the visible share of the page', () => {
    expect(thumbOf(600, 1200, 0, 30).size).toBe(200)
  })

  it('travels the rest of the track', () => {
    expect(thumbOf(600, 1200, 0.5, 30).offset).toBe(200)
    expect(thumbOf(600, 1200, 1.2, 30).offset).toBe(400)
  })

  it('keeps a minimum and never outgrows the track', () => {
    expect(thumbOf(600, 1_000_000, 0, 30).size).toBe(30)
    expect(thumbOf(20, 1_000_000, 0, 30).size).toBe(20)
  })

  it('is nothing when the page does not scroll', () => {
    expect(thumbOf(600, 0, 0, 30)).toEqual({ size: 0, offset: 0 })
  })
})

describe('scrollbar positions', () => {
  it('maps a point of the track to a place on the page', () => {
    expect(scrollAtPoint(300, 600, 1200)).toBe(600)
    expect(scrollAtPoint(900, 600, 1200)).toBe(1200)
  })

  it('moves the page as far as the held thumb moves', () => {
    expect(scrollOfHeldThumb(50, 50, 600, 200, 1200)).toBe(0)
    expect(scrollOfHeldThumb(150, 50, 600, 200, 1200)).toBe(300)
    expect(scrollOfHeldThumb(900, 50, 600, 200, 1200)).toBe(1200)
  })
})

describe('the place kept through a resize', () => {
  const before = [
    { top: 0, height: 900 },
    { top: 900, height: 2700 },
    { top: 3600, height: 900 },
  ]
  const after = [
    { top: 0, height: 650 },
    { top: 650, height: 1950 },
    { top: 2600, height: 650 },
  ]

  it('finds the block at the top of the window', () => {
    expect(spanAt(1196, before)).toBe(1)
    expect(spanAt(900, before)).toBe(1)
    expect(spanAt(4500, before)).toBe(-1)
    expect(spanAt(-1, before)).toBe(-1)
  })

  it('keeps the same share of the same block', () => {
    const kept = keptScroll(1196, before[1]!, after[1]!)
    expect((kept - after[1]!.top) / after[1]!.height).toBeCloseTo(296 / 2700, 9)
  })

  it('keeps the top of a block at the top', () => {
    expect(keptScroll(3600, before[2]!, after[2]!)).toBe(2600)
  })

  it('keeps the bottom of the page at the bottom', () => {
    const tall = {
      spans: [
        { top: 0, height: 900 },
        { top: 900, height: 2000 },
      ],
      limit: 2000,
    }
    const low = {
      spans: [
        { top: 0, height: 650 },
        { top: 650, height: 2000 },
      ],
      limit: 2000,
    }
    expect(placeAfter(2000, tall, low)).toBe(2000)
  })

  it('keeps the share of the block above the bottom', () => {
    const page = { spans: before, limit: 3600 }
    expect(placeAfter(1196, page, { spans: after, limit: 2600 })).toBe(
      keptScroll(1196, before[1]!, after[1]!)
    )
  })

  it('keeps the distance to the next block from a gap between two', () => {
    const gapped = {
      spans: [
        { top: 0, height: 500 },
        { top: 600, height: 500 },
      ],
      limit: 1000,
    }
    const wider = {
      spans: [
        { top: 0, height: 800 },
        { top: 900, height: 500 },
      ],
      limit: 1300,
    }
    expect(placeAfter(550, gapped, wider)).toBe(850)
  })

  it('keeps the distance to the bottom of the last block below it', () => {
    const page = { spans: [{ top: 0, height: 500 }], limit: 2000 }
    const after = { spans: [{ top: 0, height: 800 }], limit: 2300 }
    expect(placeAfter(700, page, after)).toBe(1000)
  })

  it('leaves the place to the browser above the first block', () => {
    const page = { spans: [{ top: 100, height: 900 }], limit: 500 }
    expect(placeAfter(40, page, page)).toBeNull()
  })

  it('keeps a page that does not scroll at its top', () => {
    const page = { spans: [{ top: 0, height: 600 }], limit: 0 }
    expect(
      placeAfter(0, page, { spans: [{ top: 0, height: 900 }], limit: 300 })
    ).toBe(0)
  })
})

describe('inner scrollers', () => {
  it('leave a scroller with scroll snap to the browser', () => {
    const snapOf = new Map([
      ['carousel', 'none'],
      ['slider', 'x mandatory'],
    ])
    vi.stubGlobal('getComputedStyle', (node: { id: string }) => ({
      scrollSnapType: snapOf.get(node.id),
    }))
    const { prevent } = LENIS_OPTIONS
    const nodeOf = (id: string) => ({ id }) as unknown as HTMLElement
    expect(prevent?.(nodeOf('carousel'))).toBe(false)
    expect(prevent?.(nodeOf('slider'))).toBe(true)
    vi.unstubAllGlobals()
  })
})

describe('a focused element in an inner scroller', () => {
  it('scrolls by the least that shows it whole, and not at all when it is', () => {
    expect(nearestShift(1198, 400, 0, 1244)).toBe(354)
    expect(nearestShift(-46, 400, 0, 1244)).toBe(-46)
    expect(nearestShift(100, 400, 0, 1244)).toBe(0)
    expect(nearestShift(100, 2000, 0, 1244)).toBe(100)
  })
})
