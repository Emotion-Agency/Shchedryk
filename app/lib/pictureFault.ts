type Picture = {
  asked?: string
  sizes: string
  srcset: string
  width: number
  drawnWidth: number
  widestScreen: number
}

const ROUNDING = 1
const SLIP = 10
const UNSEEN_LOSS = 0.95
const FILE_WIDTH = / (\d+)w(?=,|$)/g
const FLUID = /(?:\(max-width: (\d+)px\) )?([\d.]+)vw$/

const listFault = (asked: string, { sizes, srcset, widestScreen }: Picture) => {
  const made = sizes.split(', ').filter(Boolean)
  const lost = asked.split(/[\s,]+/).filter(Boolean).length - made.length
  if (lost > 0)
    return `\`sizes\` lost ${lost} of its entries: a breakpoint nobody knows, one written twice, or a unit other than vw and px.`

  const files = [...srcset.matchAll(FILE_WIDTH)].map(([, px]) => Number(px))
  const smallest = Math.min(...files)
  if (smallest < SLIP)
    return `one of its files is ${smallest} px wide: \`sizes\` has an entry in vw without a known breakpoint.`

  const largest = Math.max(...files)
  const spans = made.map(entry => {
    const [, screen = widestScreen, share = 0] = FLUID.exec(entry) ?? []
    return (Number(screen) * Number(share)) / 100
  })
  const widest = Math.round(Math.max(...spans))
  return largest < widest * UNSEEN_LOSS
    ? `drawn up to ${widest} px wide, but its largest file is ${largest}. Add a larger breakpoint to \`sizes\`, \`uls:\` is the last.`
    : null
}

export const pictureFault = (picture: Picture) => {
  const { asked, width, drawnWidth } = picture
  if (asked) return listFault(asked, picture)
  if (!drawnWidth || Math.abs(drawnWidth - width) <= ROUNDING) return null
  const drawn = Math.round(drawnWidth)
  return `drawn ${drawn} px wide, but its file is made for ${width}. Give it \`sizes\`, \`${drawn}px\` if that never changes.`
}
