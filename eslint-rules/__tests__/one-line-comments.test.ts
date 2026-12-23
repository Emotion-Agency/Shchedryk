import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import vueParser from 'vue-eslint-parser'
import rule from '../one-line-comments.mjs'

const RULE = 'emotion/one-line-comments'

const problemsIn = (code: string, languageOptions = {}) =>
  new Linter()
    .verify(code, {
      languageOptions,
      plugins: { emotion: { rules: { 'one-line-comments': rule } } },
      rules: { [RULE]: 'error' },
    })
    .filter(problem => problem.ruleId === RULE).length

describe('one-line-comments', () => {
  it('allows a single line and tool directives', () => {
    expect(problemsIn('// Safari drops the first frame\nlet a')).toBe(0)
    expect(
      problemsIn('// eslint-disable-next-line\n// @ts-expect-error\nlet a')
    ).toBe(0)
  })

  it('allows separate single lines', () => {
    expect(problemsIn('// one\nlet a\n// two\nlet b')).toBe(0)
  })

  it('reports blocks and runs of lines', () => {
    expect(problemsIn('/*\n * long\n */\nlet a')).toBe(1)
    expect(problemsIn('// one\n// two\n// three\nlet a')).toBe(2)
    expect(problemsIn('/* one */\n/* two */\nlet a')).toBe(1)
  })

  it('reads the template of a component', () => {
    const vue = (comment: string) =>
      problemsIn(`<template>\n${comment}\n<p>a</p>\n</template>`, {
        parser: vueParser,
      })
    expect(vue('<!-- one -->')).toBe(0)
    expect(vue('<!-- one\n two -->')).toBe(1)
    expect(vue('<!-- one -->\n<!-- two -->')).toBe(1)
  })
})
