import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('defineNuxtConfig', (config: unknown) => config)
const { default: config } = await import('../../nuxt.config')

describe('fonts', () => {
  it('declares every family once, in the HTML, not in each stylesheet', () => {
    const families = config.fonts?.families ?? []
    expect(families.length).toBeGreaterThan(0)
    expect(families.filter(family => !family.global)).toEqual([])
  })
})
