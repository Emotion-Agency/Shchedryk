import Lenis from 'lenis'
import { gsap, ScrollTrigger } from '~/lib/gsap'
import { onTick } from '~/lib/ticker'
import { JUMP_PX, LENIS_OPTIONS, REFRESH_DELAY_SECONDS } from './config'
import { PlaceKeeper } from './PlaceKeeper'
import { revealFocusInScrollers } from './revealFocus'
import { Scrollbar } from './Scrollbar'
import { TouchFling } from './TouchFling'

type ScrollTarget = Parameters<Lenis['scrollTo']>[0]
type ScrollToOptions = Parameters<Lenis['scrollTo']>[1]

class ScrollManager {
  private lenis: Lenis | null = null
  private cleanups: (() => void)[] = []
  private locks = new Set<symbol>()
  private wasGliding = false

  init() {
    if (this.lenis) return

    const touch = new TouchFling()
    const lenis = new Lenis({
      ...LENIS_OPTIONS,
      virtualScroll: data =>
        !lenis.prefersReducedMotion && touch.handle(lenis, data),
    })
    const scrollbar = new Scrollbar(lenis)
    const keeper = new PlaceKeeper(lenis)

    const step = (seconds: number) => {
      this.yieldToJump(lenis)
      lenis.raf(seconds * 1000)
      this.wasGliding = lenis.isScrolling === 'smooth'
      scrollbar.update()
    }

    this.lenis = lenis
    this.cleanups = [
      onTick(step, { first: true }),
      lenis.on('scroll', ScrollTrigger.update),
      this.refreshOnContentResize(),
      this.yieldToKeyboard(),
      revealFocusInScrollers(),
      () => scrollbar.destroy(),
      () => keeper.destroy(),
      () => lenis.destroy(),
    ]
    if (this.locks.size) lenis.stop()
  }

  destroy() {
    this.cleanups.forEach(cleanup => cleanup())
    this.cleanups = []
    this.lenis = null
  }

  scrollTo(target: ScrollTarget, options?: ScrollToOptions) {
    this.lenis?.scrollTo(target, options)
  }

  private halt() {
    this.lenis?.reset()
  }

  lock() {
    const key = Symbol('lock')
    this.locks.add(key)
    this.lenis?.stop()

    return () => {
      this.locks.delete(key)
      if (!this.locks.size) this.lenis?.start()
    }
  }

  get scroll() {
    return this.lenis?.actualScroll ?? 0
  }

  get limit() {
    return this.lenis?.limit ?? 0
  }

  get velocity() {
    return this.lenis?.velocity ?? 0
  }

  private yieldToJump(lenis: Lenis) {
    if (!this.wasGliding) return
    const isMovedByOthers =
      Math.abs(lenis.actualScroll - lenis.animatedScroll) > JUMP_PX
    if (isMovedByOthers) this.halt()
  }

  private yieldToKeyboard() {
    const stopGlide = () => {
      if (this.lenis?.isScrolling === 'smooth') this.halt()
    }
    window.addEventListener('keydown', stopGlide)
    return () => window.removeEventListener('keydown', stopGlide)
  }

  private refreshOnContentResize() {
    const refresh = gsap
      .delayedCall(REFRESH_DELAY_SECONDS, () => ScrollTrigger.refresh())
      .pause()
    const observer = new ResizeObserver(() => refresh.restart(true))
    observer.observe(document.body)

    return () => {
      observer.disconnect()
      refresh.kill()
    }
  }
}

let manager: ScrollManager | null = null

export const getScrollManager = () => (manager ??= new ScrollManager())
