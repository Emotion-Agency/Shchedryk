import type Lenis from 'lenis'
import { scrollAtPoint, scrollOfHeldThumb } from './track'

type Elements = {
  bar: HTMLElement
  thumb: HTMLElement
}

export class ScrollbarDrag {
  private pointerId: number | null = null
  private grab: number | null = null
  private skipNextClick = false

  constructor(
    private readonly elements: Elements,
    private readonly lenis: Lenis
  ) {
    const { bar } = elements
    bar.addEventListener('pointerdown', this.onPointerDown)
    bar.addEventListener('pointermove', this.onPointerMove)
    bar.addEventListener('lostpointercapture', this.onRelease)
    bar.addEventListener('click', this.onClick)
  }

  destroy() {
    const { bar } = this.elements
    bar.removeEventListener('pointerdown', this.onPointerDown)
    bar.removeEventListener('pointermove', this.onPointerMove)
    bar.removeEventListener('lostpointercapture', this.onRelease)
    bar.removeEventListener('click', this.onClick)
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || this.pointerId !== null) return

    const { bar, thumb } = this.elements
    event.preventDefault()
    bar.setPointerCapture(event.pointerId)
    thumb.classList.add('is-active')

    this.pointerId = event.pointerId
    this.skipNextClick = event.pointerType === 'touch'
    this.grab =
      event.target === thumb
        ? event.clientY - thumb.getBoundingClientRect().top
        : null
  }

  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== this.pointerId || this.lenis.isStopped) return

    this.skipNextClick = true
    this.lenis.scrollTo(this.scrollFor(event.clientY))
  }

  private readonly onRelease = () => {
    this.pointerId = null
    this.elements.thumb.classList.remove('is-active')
  }

  private readonly onClick = (event: MouseEvent) => {
    const isDragEnd = this.skipNextClick
    this.skipNextClick = false
    if (isDragEnd || this.lenis.isStopped) return

    this.lenis.scrollTo(this.scrollFor(event.clientY))
  }

  private scrollFor(clientY: number) {
    const { bar, thumb } = this.elements
    const { limit } = this.lenis
    const y = clientY - bar.getBoundingClientRect().top
    const track = bar.clientHeight

    return this.grab === null
      ? scrollAtPoint(y, track, limit)
      : scrollOfHeldThumb(y, this.grab, track, thumb.offsetHeight, limit)
  }
}
