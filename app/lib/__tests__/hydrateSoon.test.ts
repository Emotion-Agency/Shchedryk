import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateSoon } from '../hydrateSoon'

type Listening = { type: string; wake: () => void; options: unknown }

class FakeElement {
  listening: Listening[] = []

  addEventListener(type: string, wake: () => void, options: unknown) {
    this.listening.push({ type, wake, options })
  }

  removeEventListener(type: string, wake: () => void) {
    this.listening = this.listening.filter(
      entry => entry.type !== type || entry.wake !== wake
    )
  }

  dispatch(type: string) {
    this.listening
      .filter(entry => entry.type === type)
      .forEach(entry => entry.wake())
  }
}

class FakeObserver {
  static last: FakeObserver
  observed: unknown[] = []
  isConnected = true

  constructor(
    public report: (entries: { isIntersecting: boolean }[]) => void,
    public options: unknown
  ) {
    FakeObserver.last = this
  }

  observe(element: unknown) {
    this.observed.push(element)
  }

  disconnect() {
    this.isConnected = false
  }
}

const asWindowFunction = <Args extends unknown[], Result>(
  run: (...args: Args) => Result
) =>
  function (this: unknown, ...args: Args) {
    if (this !== undefined && this !== globalThis)
      throw new TypeError('Illegal invocation')
    return run(...args)
  }

const start = () => {
  const elements = [new FakeElement(), new FakeElement()]
  const idle = { pending: new Map<number, () => void>(), lastId: 0 }
  const hydrate = vi.fn()
  const strategy = hydrateSoon({
    requestIdleCallback: asWindowFunction((callback: IdleRequestCallback) => {
      idle.lastId++
      idle.pending.set(idle.lastId, () => callback({} as IdleDeadline))
      return idle.lastId
    }),
    cancelIdleCallback: asWindowFunction((id: number) => {
      idle.pending.delete(id)
    }),
  })
  const stop = strategy(hydrate, each =>
    elements.forEach(element => each(element as unknown as Element))
  )
  const runIdle = () => [...idle.pending.values()].forEach(run => run())
  return { elements, idle, hydrate, stop, runIdle }
}

describe('hydrateSoon', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('IntersectionObserver', FakeObserver)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('wakes when the browser is idle', () => {
    const { hydrate, runIdle } = start()
    expect(hydrate).not.toHaveBeenCalled()
    runIdle()
    expect(hydrate).toHaveBeenCalledOnce()
  })

  it('wakes inside the event that reaches a section, so the event finds it alive', () => {
    const { elements, hydrate } = start()
    elements[1]!.dispatch('pointerdown')
    expect(hydrate).toHaveBeenCalledOnce()
  })

  it('wakes a section near the screen in a task of its own', () => {
    const { hydrate } = start()
    FakeObserver.last.report([{ isIntersecting: true }])
    FakeObserver.last.report([{ isIntersecting: true }])
    expect(hydrate).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(hydrate).toHaveBeenCalledOnce()
  })

  it('ignores a section that leaves the margin without entering it', () => {
    const { hydrate } = start()
    FakeObserver.last.report([{ isIntersecting: false }])
    vi.runAllTimers()
    expect(hydrate).not.toHaveBeenCalled()
  })

  it('wakes once, whatever comes after', () => {
    const { elements, hydrate, runIdle } = start()
    elements[0]!.dispatch('focus')
    runIdle()
    FakeObserver.last.report([{ isIntersecting: true }])
    vi.runAllTimers()
    elements[0]!.dispatch('click')
    expect(hydrate).toHaveBeenCalledOnce()
  })

  it('frees the listeners, the observer and the idle callback when it wakes', () => {
    const { elements, idle } = start()
    FakeObserver.last.report([{ isIntersecting: true }])
    elements[0]!.dispatch('keydown')
    expect(elements.flatMap(element => element.listening)).toEqual([])
    expect(FakeObserver.last.isConnected).toBe(false)
    expect(idle.pending.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('frees all of it when the section goes before it wakes', () => {
    const { elements, idle, hydrate, stop } = start()
    stop()
    vi.runAllTimers()
    expect(elements.flatMap(element => element.listening)).toEqual([])
    expect(FakeObserver.last.isConnected).toBe(false)
    expect(idle.pending.size).toBe(0)
    expect(hydrate).not.toHaveBeenCalled()
  })

  it('listens in the capture phase and passively, never to a touch that would hold the scroll', () => {
    const { elements } = start()
    const listening = elements[0]!.listening
    expect(listening.map(entry => entry.type)).not.toContain('touchstart')
    expect(listening.map(entry => entry.type)).toContain('pointerdown')
    listening.forEach(entry =>
      expect(entry.options).toEqual({ capture: true, passive: true })
    )
    expect(FakeObserver.last.observed).toEqual(elements)
  })
})
