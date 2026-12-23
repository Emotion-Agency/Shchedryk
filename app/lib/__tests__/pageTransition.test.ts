import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gsap } from '~/lib/gsap'
import { getMovingPage, getPagePhase, pageTransition } from '../pageTransition'

type Hook<A extends unknown[]> =
  ((...args: A) => void) | ((...args: A) => void)[]

const run = <A extends unknown[]>(hook: Hook<A> | undefined, ...args: A) =>
  [hook].flat().forEach(fn => fn?.(...args))

const pageThat = (isConnected: boolean) =>
  ({ isConnected, style: {} }) as unknown as Element

const leave = (
  page: Element,
  done = () => run(pageTransition.onAfterLeave, page)
) => run(pageTransition.onLeave, page, done)

const finishLeaving = (page: Element) =>
  gsap.getTweensOf(page).forEach(tween => tween.progress(1))

class FakeElement {
  readonly attributes = new Map<string, string>()
  readonly focus = vi.fn()
  readonly style = {}
  isConnected = true
  constructor(readonly naturalTabIndex = -1) {}
  get tabIndex() {
    const own = this.attributes.get('tabindex')
    return own === undefined ? this.naturalTabIndex : Number(own)
  }
  set tabIndex(value: number) {
    this.attributes.set('tabindex', String(value))
  }
  hasAttribute(name: string) {
    return this.attributes.has(name)
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }
}

const arrive = (page: FakeElement, hash: string, byId: FakeElement | null) => {
  vi.stubGlobal('HTMLElement', FakeElement)
  vi.stubGlobal('location', { hash })
  vi.stubGlobal('document', { getElementById: () => byId })
  const element = page as unknown as Element
  run(pageTransition.onEnter, element, () => {})
  run(pageTransition.onEnterCancelled, element)
}

const settleOn = (page: FakeElement) =>
  run(pageTransition.onAfterEnter, page as unknown as Element)

describe('pageTransition', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })))
  afterEach(() => vi.unstubAllGlobals())

  it('a page replaced before it was shown leaves together with the shown one', () => {
    const shown = pageThat(true)
    const unseen = pageThat(false)
    const unseenDone = vi.fn()
    leave(shown)
    leave(unseen, unseenDone)
    expect(getMovingPage()).toBe(shown)
    expect(getPagePhase()).toBe('leaving')
    expect(gsap.getTweensOf(unseen)).toHaveLength(0)
    expect(unseenDone).not.toHaveBeenCalled()
    finishLeaving(shown)
    expect(unseenDone).toHaveBeenCalledOnce()
    expect(getMovingPage()).toBeNull()
  })

  it('focuses the new page and frees it once the page has come', () => {
    const page = new FakeElement()
    arrive(page, '', null)
    expect(page.focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(page.tabIndex).toBe(-1)
    settleOn(page)
    expect(page.hasAttribute('tabindex')).toBe(false)
  })

  it('focuses the element a link to a section leads to', () => {
    const page = new FakeElement()
    const section = new FakeElement()
    arrive(page, '#pictures', section)
    expect(section.focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(page.focus).not.toHaveBeenCalled()
    settleOn(page)
    expect(section.hasAttribute('tabindex')).toBe(false)
  })

  it('marks the element it holds focus on, which draws no ring', () => {
    const page = new FakeElement()
    const section = new FakeElement()
    arrive(page, '#pictures', section)
    expect(section.hasAttribute('data-focus-holder')).toBe(true)
    settleOn(page)
    expect(section.hasAttribute('data-focus-holder')).toBe(false)
  })

  it('leaves the tabindex an element has of its own', () => {
    const page = new FakeElement()
    const section = new FakeElement()
    section.setAttribute('tabindex', '-1')
    arrive(page, '#pictures', section)
    settleOn(page)
    expect(section.tabIndex).toBe(-1)
  })

  it('focuses the page when the section is not there', () => {
    const page = new FakeElement()
    arrive(page, '#gone', null)
    expect(page.focus).toHaveBeenCalledOnce()
  })

  it('a page replaced before it was shown leaves at once when nothing else leaves', () => {
    const unseenDone = vi.fn()
    leave(pageThat(false), unseenDone)
    expect(unseenDone).toHaveBeenCalledOnce()
    expect(getMovingPage()).toBeNull()
  })
})
