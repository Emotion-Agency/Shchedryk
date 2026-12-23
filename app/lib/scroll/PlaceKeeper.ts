import type Lenis from 'lenis'
import { placeAfter, type Page } from './place'

const SAME_PX = 0.5

const windowOf = () => {
  const { clientWidth, clientHeight } = document.documentElement
  return `${clientWidth}x${clientHeight}`
}

const isInFlow = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement &&
  !['fixed', 'absolute'].includes(getComputedStyle(element).position)

const blocksOf = () =>
  [...(document.querySelector('main')?.children ?? [])].filter(isInFlow)

const pageTopOf = (element: HTMLElement): number =>
  element.offsetTop +
  (element.offsetParent instanceof HTMLElement
    ? pageTopOf(element.offsetParent)
    : 0)

const pageOf = (blocks: HTMLElement[]): Page => ({
  spans: blocks.map(block => ({
    top: pageTopOf(block),
    height: block.offsetHeight,
  })),
  limit: document.documentElement.scrollHeight - innerHeight,
})

const isSameList = (a: Element[], b: Element[]) =>
  a.length === b.length && a.every((element, index) => element === b[index])

const isNear = (a: number, b: number) => Math.abs(a - b) < SAME_PX

export class PlaceKeeper {
  private blocks: HTMLElement[] = []
  private page: Page = { spans: [], limit: 0 }
  private window = windowOf()
  private readonly observer = new ResizeObserver(() => this.onChange())
  private readonly onWindowResize = () => this.onChange()

  constructor(private readonly lenis: Lenis) {
    this.observer.observe(document.body)
    addEventListener('resize', this.onWindowResize)
  }

  destroy() {
    this.observer.disconnect()
    removeEventListener('resize', this.onWindowResize)
  }

  private onChange() {
    if (windowOf() !== this.window) this.keep()
    this.measure()
  }

  private keep() {
    const { lenis } = this
    const scroll = lenis.animatedScroll
    const blocks = blocksOf()
    if (!isSameList(blocks, this.blocks)) return
    lenis.resize()
    const kept = placeAfter(scroll, this.page, pageOf(blocks))
    if (
      kept === null ||
      (isNear(kept, scroll) && isNear(kept, lenis.actualScroll))
    )
      return
    lenis.scrollTo(kept, { immediate: true, force: true })
  }

  private measure() {
    const blocks = blocksOf()
    this.page = pageOf(blocks)
    this.window = windowOf()
    this.blocks
      .filter(block => !blocks.includes(block))
      .forEach(block => this.observer.unobserve(block))
    blocks
      .filter(block => !this.blocks.includes(block))
      .forEach(block => this.observer.observe(block))
    this.blocks = blocks
  }
}
