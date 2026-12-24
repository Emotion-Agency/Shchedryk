import { readFileSync } from 'node:fs'

const readBreakpoints = () => {
  const path = './app/assets/styles/helpers/variables.scss'
  const scss = readFileSync(new URL(path, import.meta.url), 'utf8')
  const found = scss.matchAll(/^\$(\w+): (\d+)px;/gm)
  return Object.fromEntries([...found].map(([, name, px]) => [name, +px]))
}

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },

  modules: [
    '@vueuse/nuxt',
    '@nuxt/eslint',
    '@nuxt/icon',
    '@nuxt/fonts',
    '@nuxt/image',
    '@vee-validate/nuxt',
  ],

  css: ['~/assets/styles/index.scss'],

  hooks: {
    'build:manifest': manifest => {
      Object.values(manifest).forEach(chunk => {
        chunk.prefetch = false
      })
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Shchedryk',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        { name: 'theme-color', content: '#0a1422' },
      ],
      link: [{ rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }],
    },
  },

  runtimeConfig: {
    public: { siteUrl: 'https://shchedryk.emotion-agency.com' },
  },

  routeRules: {
    '/': { prerender: true },
  },

  typescript: {
    strict: false,
  },

  vite: {
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: '@use "~/assets/styles/helpers/index.scss" as *;',
        },
      },
    },
    optimizeDeps: {
      include: ['gsap', 'gsap/ScrollTrigger', 'lenis', 'reka-ui', 'valibot'],
    },
  },

  eslint: {
    config: {
      typescript: true,
    },
  },

  fonts: {
    families: [
      {
        name: 'Bona Nova',
        provider: 'google',
        weights: [400, 700],
        styles: ['normal'],
        subsets: ['latin'],
        global: true,
      },
      {
        name: 'Manrope',
        provider: 'google',
        weights: [400, 500],
        styles: ['normal'],
        subsets: ['latin'],
        global: true,
      },
    ],
    experimental: { disableLocalFallbacks: true },
  },

  image: {
    screens: readBreakpoints(),
    quality: 80,
    ipx: { modifiers: { format: 'webp' } },
  },

  veeValidate: {
    typedSchemaPackage: 'valibot',
  },

  icon: {
    serverBundle: {
      collections: ['lucide'],
    },
  },
})
