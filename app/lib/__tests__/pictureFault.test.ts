import { createImage } from '@nuxt/image/runtime'
import { describe, expect, it } from 'vitest'
import { pictureFault } from '../pictureFault'

const screens = {
  br4: 460,
  br3: 660,
  br2: 768,
  md: 768,
  br1: 960,
  '2xl': 1536,
  uls: 2100,
}
const { getSizes } = createImage({
  provider: 'plain',
  providers: { plain: { setup: () => ({ getImage: url => ({ url }) }) } },
  presets: {},
  screens,
  densities: [1, 2],
} as unknown as Parameters<typeof createImage>[0])

const fault = (asked?: string, drawnWidth = 800) => {
  const modifiers = { width: 800, height: 600 }
  const { sizes = '', srcset = '' } = getSizes('/a.jpg', {
    sizes: asked,
    modifiers,
  } as Parameters<typeof getSizes>[1])
  const widestScreen = screens.uls
  const picture = { asked, sizes, srcset, drawnWidth, widestScreen }
  return pictureFault({ ...picture, width: modifiers.width })
}

describe('pictureFault', () => {
  it.each([
    'br4:100vw br1:50vw uls:50vw',
    'br4:33.3vw uls:33.3vw',
    'uls:50vw, br4:100vw',
    '300px',
    'br4:300px',
    'br4:90vw br1:600px',
    'br4:100vw br1:20vw',
    '600:100vw uls:50vw',
  ])('has nothing against %s', asked => {
    expect(fault(asked, 300)).toBeNull()
  })

  it('has nothing against a picture of its own size, or one not laid out', () => {
    expect(fault()).toBeNull()
    expect(fault(undefined, 800.6)).toBeNull()
    expect(fault(undefined, 0)).toBeNull()
  })

  it('names a picture without sizes that is drawn at another width', () => {
    expect(fault(undefined, 1386)).toContain('drawn 1386 px wide')
    expect(fault(undefined, 300)).toContain('`300px`')
  })

  it.each([
    '100vw',
    '100vw br1:50vw uls:50vw',
    'br4:100vw 50vw uls:50vw',
    'br4:100vw 3xl:50vw uls:50vw',
  ])('names the tiny file in %s', asked => {
    expect(fault(asked)).toContain('px wide: `sizes` has an entry')
  })

  it.each(['br4:100vw br1:50vw', 'br4:100vw uls:300px', 'br4:100vw uls:20vw'])(
    'names the screens that get a small file in %s',
    asked => {
      expect(fault(asked)).toContain('its largest file is')
    }
  )

  it.each([
    'br:100vw uls:50vw',
    'br4:100% uls:50vw',
    'br4:0px uls:50vw',
    'br4:100vw br4:50vw uls:50vw',
    'br2:100vw md:50vw uls:50vw',
    '300px 400px',
    'br4::300px',
  ])('names the entry the library drops from %s', asked => {
    expect(fault(asked)).toContain('lost 1 of its entries')
  })
})
