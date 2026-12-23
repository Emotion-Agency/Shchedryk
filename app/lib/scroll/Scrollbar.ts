import type Lenis from 'lenis'
import { SCROLLBAR } from './config'
import { Inactivity } from './Inactivity'
import { ScrollbarDrag } from './ScrollbarDrag'
import { thumbOf } from './track'

const createElements = () => {
  const bar = document.createElement('div')
  bar.className = 'scrollbar'
  bar.setAttribute('aria-hidden', 'true')
  bar.setAttribute('data-lenis-prevent-touch', '')

  const thumb = document.createElement('span')
  thumb.className = 'scrollbar__thumb'

  bar.append(thumb)
  document.body.append(bar)
  return { bar, thumb }
}

export class Scrollbar {
  private readonly elements = createElements()
  private readonly drag: ScrollbarDrag
  private readonly trackObserver: ResizeObserver
  private readonly inactivity = new Inactivity(
    isActive => this.elements.thumb.classList.toggle('is-scrolling', isActive),
    SCROLLBAR.hideDelayMs
  )

  private track = 0
  private drawn = ''

  constructor(private readonly lenis: Lenis) {
    const { bar } = this.elements
    this.drag = new ScrollbarDrag(this.elements, lenis)
    this.trackObserver = new ResizeObserver(() => {
      this.track = bar.clientHeight
    })
    this.trackObserver.observe(bar)
    bar.addEventListener('pointerenter', this.onPointerEnter)
  }

  update() {
    const { bar, thumb } = this.elements
    const { limit, progress, isScrolling, isStopped } = this.lenis
    const { size, offset } = thumbOf(
      this.track,
      limit,
      progress,
      SCROLLBAR.minThumbPx
    )
    const next = `${size.toFixed(1)} ${offset.toFixed(1)} ${isStopped}`

    if (next !== this.drawn) {
      this.drawn = next
      bar.classList.toggle('is-hidden', isStopped)
      thumb.style.height = `${size.toFixed(1)}px`
      thumb.style.transform = `translateY(${offset.toFixed(1)}px)`
    }
    if (isScrolling) this.inactivity.wake()
  }

  destroy() {
    this.trackObserver.disconnect()
    this.drag.destroy()
    this.inactivity.destroy()
    this.elements.bar.remove()
  }

  private readonly onPointerEnter = () => this.inactivity.wake()
}
