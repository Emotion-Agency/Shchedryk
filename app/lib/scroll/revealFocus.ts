const SCROLLING = new Set(['auto', 'scroll'])

export const nearestShift = (
  start: number,
  length: number,
  areaStart: number,
  areaLength: number
) => {
  const before = start - areaStart
  const after = start + length - (areaStart + areaLength)
  if (before < 0) return before
  if (after > 0) return Math.min(after, before)
  return 0
}

const isScrolledAlong = (overflow: string, size: number, shown: number) =>
  SCROLLING.has(overflow) && size > shown

const scrollerOf = (element: Element) => {
  const root = document.scrollingElement
  for (let parent = element.parentElement; parent;) {
    if (parent === root || parent === document.body) return null
    const { overflowX, overflowY } = getComputedStyle(parent)
    const isScroller =
      isScrolledAlong(overflowX, parent.scrollWidth, parent.clientWidth) ||
      isScrolledAlong(overflowY, parent.scrollHeight, parent.clientHeight)
    if (isScroller) return parent
    parent = parent.parentElement
  }
  return null
}

const paddingOf = (value: string) => parseFloat(value) || 0

const reveal = (element: Element) => {
  const scroller = scrollerOf(element)
  if (!scroller) return
  const box = element.getBoundingClientRect()
  const frame = scroller.getBoundingClientRect()
  const style = getComputedStyle(scroller)
  const insetLeft = paddingOf(style.scrollPaddingLeft)
  const insetTop = paddingOf(style.scrollPaddingTop)
  const left = nearestShift(
    box.left,
    box.width,
    frame.left + scroller.clientLeft + insetLeft,
    scroller.clientWidth - insetLeft - paddingOf(style.scrollPaddingRight)
  )
  const top = nearestShift(
    box.top,
    box.height,
    frame.top + scroller.clientTop + insetTop,
    scroller.clientHeight - insetTop - paddingOf(style.scrollPaddingBottom)
  )
  if (!left && !top) return
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches
  scroller.scrollBy({ left, top, behavior: isStill ? 'instant' : 'smooth' })
}

export const revealFocusInScrollers = () => {
  const onFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof Element) || !target.matches(':focus-visible'))
      return
    setTimeout(() => reveal(target))
  }
  document.addEventListener('focusin', onFocus)
  return () => document.removeEventListener('focusin', onFocus)
}
