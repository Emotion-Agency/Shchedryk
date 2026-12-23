type Idle = Pick<Window, 'requestIdleCallback' | 'cancelIdleCallback'>
type ForEachElement = (each: (element: Element) => void) => void

const NEAR_MARGIN = '100% 0px'
const WAKING_EVENTS = [
  'pointerover',
  'pointerdown',
  'focus',
  'keydown',
  'click',
] as const
const LISTENING = { capture: true, passive: true } as const

export const hydrateSoon =
  ({ requestIdleCallback, cancelIdleCallback }: Idle) =>
  (hydrate: () => void, forEachElement: ForEachElement) => {
    const elements: Element[] = []
    forEachElement(element => {
      elements.push(element)
    })
    let isAwake = false
    let nearTimer: number | undefined
    const near = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting))
          nearTimer ??= window.setTimeout(wake)
      },
      { rootMargin: NEAR_MARGIN }
    )
    const stop = () => {
      near.disconnect()
      cancelIdleCallback(idleId)
      window.clearTimeout(nearTimer)
      elements.forEach(element =>
        WAKING_EVENTS.forEach(type =>
          element.removeEventListener(type, wake, LISTENING)
        )
      )
    }
    const wake = () => {
      if (isAwake) return
      isAwake = true
      stop()
      hydrate()
    }
    const idleId = requestIdleCallback(wake)
    elements.forEach(element => {
      near.observe(element)
      WAKING_EVENTS.forEach(type =>
        element.addEventListener(type, wake, LISTENING)
      )
    })
    return stop
  }
