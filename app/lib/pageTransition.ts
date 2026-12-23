import type { TransitionProps } from 'vue'
import { gsap, ScrollTrigger } from '~/lib/gsap'
import { onTick } from '~/lib/ticker'

const RISE_PX = 40
const LEAVE_SECONDS = 0.35
const TICKS_BEFORE_ENTER = 2
const FOCUS_HOLDER = 'data-focus-holder'

export type PagePhase = 'leaving' | 'waiting' | 'entering'

let moving: Element | null = null
let phase: PagePhase | null = null
let stopWaiting = () => {}
let unseenDones: (() => void)[] = []
let focusHolder: HTMLElement | null = null

export const getMovingPage = () => moving as HTMLElement | null

export const getPagePhase = () => phase

const rise = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : RISE_PX

const waitToEnter = (enter: () => void) => {
  let ticks = 0
  stopWaiting = onTick(() => {
    ticks++
    if (ticks < TICKS_BEFORE_ENTER) return
    stopWaiting()
    enter()
  })
}

const freeFocus = () => {
  focusHolder?.removeAttribute('tabindex')
  focusHolder?.removeAttribute(FOCUS_HOLDER)
  focusHolder = null
}

const hashTarget = () => {
  const id = decodeURIComponent(location.hash.slice(1))
  const target = id ? document.getElementById(id) : null
  return target instanceof HTMLElement ? target : null
}

const takeFocus = (page: Element) => {
  if (!(page instanceof HTMLElement)) return
  freeFocus()
  const target = hashTarget() ?? page
  if (!target.hasAttribute('tabindex') && target.tabIndex < 0) {
    target.tabIndex = -1
    target.setAttribute(FOCUS_HOLDER, '')
    focusHolder = target
  }
  target.focus({ preventScroll: true })
}

const leaveUnseen = (done: () => void) => {
  if (phase === 'leaving') unseenDones.push(done)
  else done()
}

const finishUnseen = () => {
  const dones = unseenDones
  unseenDones = []
  dones.forEach(done => done())
}

const settle = (page: Element) => {
  gsap.killTweensOf(page)
  if (moving !== page) return
  moving = null
  phase = null
}

export const pageTransition: TransitionProps = {
  mode: 'out-in',
  css: false,
  onBeforeEnter(page) {
    moving = page
    phase = 'waiting'
    gsap.set(page, { opacity: 0 })
  },
  onEnter(page, done) {
    takeFocus(page)
    waitToEnter(() => {
      phase = 'entering'
      gsap.fromTo(
        page,
        { opacity: 0, y: rise() },
        { opacity: 1, y: 0, clearProps: 'transform,opacity', onComplete: done }
      )
    })
  },
  onAfterEnter(page) {
    settle(page)
    freeFocus()
    ScrollTrigger.refresh()
  },
  onEnterCancelled(page) {
    stopWaiting()
    settle(page)
  },
  onLeave(page, done) {
    if (!page.isConnected) return leaveUnseen(done)
    moving = page
    phase = 'leaving'
    gsap.to(page, {
      opacity: 0,
      y: -rise(),
      duration: LEAVE_SECONDS,
      ease: 'power2.in',
      onComplete: done,
    })
  },
  onAfterLeave(page) {
    settle(page)
    finishUnseen()
  },
}
