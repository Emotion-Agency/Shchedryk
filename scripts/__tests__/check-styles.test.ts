import { describe, expect, it } from 'vitest'
import {
  fractionalSizes,
  joinedSelectors,
  longComments,
} from '../check-styles.mjs'

describe('joinedSelectors', () => {
  it('finds an element and a modifier joined to their block with &', () => {
    const scss = [
      '.hero {',
      '  &__title {',
      '    color: red;',
      '  }',
      '  &--dark {',
      '  }',
      '}',
    ]
    expect(joinedSelectors('a.scss', scss.join('\n')).map(f => f.line)).toEqual(
      [2, 5]
    )
  })

  it('finds a name joined through interpolation', () => {
    const scss = ['#{&}__title {', '#{$self}--dark {', '--#{$name}: 1;']
    expect(joinedSelectors('a.scss', scss.join('\n')).map(f => f.line)).toEqual(
      [1, 2]
    )
  })

  it('lets & stand for a state of the same element', () => {
    const scss = [
      '.hero__link {',
      '  &:hover {',
      '  }',
      '  &::after {',
      '  }',
      '  &.is-on {',
      '  }',
    ]
    expect(joinedSelectors('a.scss', scss.join('\n'))).toEqual([])
  })

  it('reads only the style blocks of a component', () => {
    const vue = [
      '<template><p>a &__b</p></template>',
      '<style lang="scss" scoped>',
      '.hero {',
      '  &__title {',
      '  }',
      '}',
      '</style>',
    ]
    expect(joinedSelectors('A.vue', vue.join('\n')).map(f => f.line)).toEqual([
      4,
    ])
  })

  it('passes a comment by', () => {
    expect(
      joinedSelectors('a.scss', '// never &__title\n.hero__title {\n}')
    ).toEqual([])
  })
})

describe('longComments', () => {
  it('lets one line stand', () => {
    const scss =
      '.hero {\n  // Safari needs this\n  top: 0;\n  /* and this */\n}'
    expect(longComments('a.scss', scss)).toEqual([])
  })

  it('finds a comment that runs over several lines', () => {
    const scss = ['// one', '// two', '.hero {', '}', '/* three', 'four */']
    expect(longComments('a.scss', scss.join('\n')).map(f => f.line)).toEqual([
      2, 5,
    ])
  })

  it('finds a run of blocks, one line each', () => {
    const scss = '/* one */\n/* two */\n.hero {\n}'
    expect(longComments('a.scss', scss).map(f => f.line)).toEqual([2])
  })
})

describe('fractionalSizes', () => {
  const find = (...lines: string[]) =>
    fractionalSizes('a.scss', lines.join('\n')).map(f => f.line)

  it('finds a fraction of a pixel, a rem and a share of the screen', () => {
    expect(
      find('top: 41.02px;', 'width: rem(37.5);', 'height: 99.5svh;')
    ).toEqual([1, 2, 3])
  })

  it('lets whole sizes and unitless fractions be', () => {
    expect(
      find('top: rem(41);', 'line-height: 1.5;', 'transition: opacity 0.3s;')
    ).toEqual([])
  })

  it('lets a fraction stand under a note', () => {
    expect(find('// the arrow sits low in its box', 'top: rem(0.5);')).toEqual(
      []
    )
  })
})
