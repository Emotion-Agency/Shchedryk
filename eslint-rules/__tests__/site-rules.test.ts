import { ESLint } from 'eslint'
import { beforeAll, describe, expect, it } from 'vitest'

const COMPONENT = 'app/components/Hero.vue'
const LIB = 'app/lib/hero.ts'

const LOADING_LIMIT = 30_000
const eslint = new ESLint()

beforeAll(async () => {
  await eslint.lintText('', { filePath: COMPONENT })
}, LOADING_LIMIT)

const rulesBrokenBy = async (filePath: string, code: string) => {
  const isVue = filePath.endsWith('.vue')
  const source = isVue ? `<script setup lang="ts">\n${code}\n</script>\n` : code
  const [result] = await eslint.lintText(`${source}\n`, { filePath })
  return result!.messages.map(({ ruleId }) => ruleId)
}

const isRefused = async (filePath: string, code: string) =>
  (await rulesBrokenBy(filePath, code)).some(rule =>
    rule?.startsWith('no-restricted-')
  )

describe('where a library may be imported', () => {
  it.each([
    [COMPONENT, "const load = () => import('gsap')\nload()"],
    [LIB, "export const load = () => import('gsap/SplitText')"],
  ])('%s refuses %s', async (file, code) => {
    expect(await isRefused(file, code)).toBe(true)
  })

  it.each([[LIB, "export { gsap } from '~/lib/gsap'"]])(
    '%s lets %s be',
    async (file, code) => {
      expect(await isRefused(file, code)).toBe(false)
    }
  )
})

describe('images', () => {
  const PICTURE = 'alt="" width="1" height="1" src="/a.jpg"'
  const isElementRefused = async (filePath: string, tag: string) => {
    const code = `<template>\n  <${tag} ${PICTURE} />\n</template>\n`
    const [result] = await eslint.lintText(code, { filePath })
    return result!.messages.some(
      ({ ruleId }) => ruleId === 'vue/no-restricted-html-elements'
    )
  }

  it.each(['img', 'NuxtImg', 'nuxt-img'])('refuses <%s>', async tag => {
    expect(await isElementRefused(COMPONENT, tag)).toBe(true)
  })

  it('lets <CustomImage> be, and <NuxtImg> inside it', async () => {
    expect(await isElementRefused(COMPONENT, 'CustomImage')).toBe(false)
    const wrapper = 'app/components/CustomImage.vue'
    expect(await isElementRefused(wrapper, 'NuxtImg')).toBe(false)
  })
})

describe('the one clock', () => {
  const GSAP = "import { gsap } from '~/lib/gsap'\n"

  it.each([
    'requestAnimationFrame(() => {})',
    'window.requestAnimationFrame(() => {})',
    'self.requestAnimationFrame(() => {})',
    'useRafFn(() => {})',
    "import { useRafFn } from '@vueuse/core'\nuseRafFn(() => {})",
    "import { useRafFn } from '#imports'\nuseRafFn(() => {})",
    `${GSAP}gsap.ticker.add(() => {})`,
    `${GSAP}gsap['ticker'].add(() => {})`,
    `${GSAP}const { ticker } = gsap\nticker.add(() => {})`,
    'export const start = (renderer: any) => renderer.setAnimationLoop(null)',
  ])('refuses %s', async code => {
    expect(await isRefused(LIB, code)).toBe(true)
  })

  it('lets the clock itself use the ticker', async () => {
    const code = `${GSAP}gsap.ticker.add(() => {})`
    expect(await isRefused('app/lib/ticker.ts', code)).toBe(false)
  })
})

describe('the easy way out', () => {
  const TEST = 'app/lib/__tests__/hero.test.ts'
  const ANY = '@typescript-eslint/no-explicit-any'
  const TS_COMMENT = '@typescript-eslint/ban-ts-comment'
  const EXCEPTION = 'emotion/explained-exceptions'

  it.each([
    [ANY, LIB, 'export const read = (value: unknown) => value as any'],
    [TS_COMMENT, LIB, '// @ts-ignore: typed wrong\nexport const a = 1'],
    [TS_COMMENT, LIB, '// @ts-expect-error\nexport const a: string = 1'],
    [EXCEPTION, LIB, '/* eslint-disable */\nexport const a = 1'],
    [EXCEPTION, LIB, '// eslint-disable-next-line no-var\nvar a = 1\na++'],
    [EXCEPTION, COMPONENT, '// eslint-disable-next-line\nvar a = 1\na++'],
    ['no-restricted-properties', TEST, "it.skip('draws', () => {})"],
    ['no-restricted-properties', TEST, "describe.only('hero', () => {})"],
    ['no-restricted-properties', TEST, 'gsap.ticker.add(() => {})'],
  ])('%s in %s refuses %s', async (rule, file, code) => {
    expect(await rulesBrokenBy(file, code)).toContain(rule)
  })

  it.each([
    [
      TS_COMMENT,
      '// @ts-expect-error: the types miss this option\nexport const a: string = 1',
    ],
    [
      EXCEPTION,
      '// eslint-disable-next-line no-var -- the widget reads a global\nvar a = 1\na++',
    ],
  ])('%s lets an explained exception be', async (rule, code) => {
    expect(await rulesBrokenBy(LIB, code)).not.toContain(rule)
  })
})
