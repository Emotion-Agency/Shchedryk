import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { Tick } from '../ticker'

const page = vi.hoisted(() => {
  const state = { scroll: 0, reads: [] as string[], ticks: [] as Tick[] }

  class FakeLenis {
    animatedScroll = 0
    isScrolling: false | 'smooth' = false
    prefersReducedMotion = false

    get actualScroll() {
      state.reads.push('scroll')
      return state.scroll
    }

    raf() {
      state.reads.push('raf')
    }

    scrollTo(target: number) {
      state.scroll = target
    }

    on() {
      return () => {}
    }

    start() {}
    stop() {}
    reset() {}
    destroy() {}
  }

  return { state, FakeLenis }
})

vi.mock('lenis', () => ({ default: page.FakeLenis }))
vi.mock('~/lib/ticker', () => ({
  onTick: (tick: Tick) => {
    page.state.ticks.push(tick)
    return () => {}
  },
}))
vi.mock('~/lib/gsap', () => ({
  gsap: {
    delayedCall: () => ({ pause: () => ({ restart() {}, kill() {} }) }),
  },
  ScrollTrigger: { update() {}, refresh() {} },
}))
vi.mock('../scroll/Scrollbar', () => ({
  Scrollbar: class {
    update() {}
    destroy() {}
  },
}))
vi.mock('../scroll/PlaceKeeper', () => ({
  PlaceKeeper: class {
    destroy() {}
  },
}))
vi.mock('../scroll/TouchFling', () => ({
  TouchFling: class {
    handle() {
      return true
    }
  },
}))
vi.mock('../scroll/revealFocus', () => ({
  revealFocusInScrollers: () => () => {},
}))

const { getScrollManager } = await import('../scroll/ScrollManager')

const tick = () => page.state.ticks.forEach(step => step(1, 16))

describe('ScrollManager.scroll', () => {
  beforeAll(() => {
    vi.stubGlobal('window', {
      addEventListener() {},
      removeEventListener() {},
    })
    vi.stubGlobal('document', { body: {} })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    )
    getScrollManager().init()
  })

  afterAll(() => {
    getScrollManager().destroy()
    vi.unstubAllGlobals()
  })

  beforeEach(() => {
    page.state.scroll = 0
    page.state.reads = []
  })

  it('is where the page is now, also between two ticks', () => {
    tick()
    getScrollManager().scrollTo(500, { immediate: true })
    expect(getScrollManager().scroll).toBe(500)
  })

  it('reads no layout in the tick after Lenis has moved the page', () => {
    tick()
    const { reads } = page.state
    expect(reads.slice(reads.indexOf('raf') + 1)).not.toContain('scroll')
  })
})
