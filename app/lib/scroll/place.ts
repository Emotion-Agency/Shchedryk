export type Span = { top: number; height: number }

export type Page = { spans: Span[]; limit: number }

const BOTTOM_EDGE_PX = 1

const bottomOf = ({ top, height }: Span) => top + height

export const spanAt = (scroll: number, spans: Span[]) =>
  spans.findIndex(({ top, height }) => scroll >= top && scroll < top + height)

export const keptScroll = (scroll: number, before: Span, after: Span) =>
  after.top + ((scroll - before.top) / before.height) * after.height

const keptInGap = (scroll: number, before: Span[], after: Span[]) => {
  const next = before.findIndex(({ top }) => top > scroll)
  if (next === 0) return null
  if (next > 0) {
    const now = after[next]
    return now ? now.top - (before[next]!.top - scroll) : null
  }
  const last = before.at(-1)
  const lastNow = after[before.length - 1]
  return last && lastNow ? bottomOf(lastNow) + scroll - bottomOf(last) : null
}

const keptAt = (scroll: number, before: Span[], after: Span[]) => {
  const index = spanAt(scroll, before)
  if (index < 0) return keptInGap(scroll, before, after)
  const was = before[index]!
  const now = after[index]
  return now ? keptScroll(scroll, was, now) : null
}

export const placeAfter = (scroll: number, before: Page, after: Page) => {
  if (before.limit > 0 && scroll >= before.limit - BOTTOM_EDGE_PX)
    return after.limit
  const kept = keptAt(scroll, before.spans, after.spans)
  return kept === null ? null : Math.min(kept, after.limit)
}
