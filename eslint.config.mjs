import withNuxt from './.nuxt/eslint.config.mjs'
import explainedExceptions from './eslint-rules/explained-exceptions.mjs'
import oneLineComments from './eslint-rules/one-line-comments.mjs'

const RAF_MESSAGE =
  "The site has one clock: use useTick() or onTick() from '~/lib/ticker'."

const FRAME_FUNCTIONS = ['requestAnimationFrame', 'cancelAnimationFrame']

const GSAP = { name: 'gsap', message: "Import GSAP from '~/lib/gsap'." }

const RAF_IMPORT = {
  regex: '^(@vueuse/.*|#imports)$',
  importNames: ['useRafFn'],
  message: RAF_MESSAGE,
}

const banLibraries = libraries => ({
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        RAF_IMPORT,
        ...libraries.map(({ name, message }) => ({
          regex: `^${name}(/.*)?$`,
          message,
        })),
      ],
    },
  ],
  'no-restricted-syntax': [
    'error',
    ...libraries.map(({ name, message }) => ({
      selector: `ImportExpression[source.value=/^${name}(\\u002F|$)/]`,
      message,
    })),
  ],
})

const banProperties = (...properties) => ({
  'no-restricted-properties': [
    'error',
    ...properties.map(property => ({ message: RAF_MESSAGE, ...property })),
  ],
})

const OTHER_CLOCKS = [
  { property: 'setAnimationLoop' },
  ...['window', 'globalThis', 'self'].flatMap(object =>
    FRAME_FUNCTIONS.map(property => ({ object, property }))
  ),
]

const GSAP_TICKER = { object: 'gsap', property: 'ticker' }

const SWITCHED_OFF_TESTS = ['it', 'test', 'describe'].flatMap(object =>
  ['skip', 'only', 'todo', 'fails'].map(property => ({
    object,
    property,
    message: 'Fix the test or delete it. Do not switch it off.',
  }))
)

const banElements = (...element) => [
  'error',
  {
    element,
    message: 'Images are <CustomImage>, or <NuxtPicture> for art direction.',
  },
]

export default withNuxt(
  { ignores: ['**/vendor/**'] },
  {
    plugins: {
      emotion: {
        rules: {
          'explained-exceptions': explainedExceptions,
          'one-line-comments': oneLineComments,
        },
      },
    },
    rules: {
      'emotion/explained-exceptions': 'error',
      'emotion/one-line-comments': 'error',
      'prefer-const': 'warn',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'vue/require-default-prop': 'off',
      'vue/no-multiple-template-root': 'off',
      'vue/no-v-html': 'off',
      'vue/no-restricted-html-elements': banElements(
        'img',
        'picture',
        'NuxtImg',
        'nuxt-img'
      ),
      'vue/html-self-closing': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/multi-word-component-names': 'off',
      'vue/v-on-event-hyphenation': 'off',
      'vue/require-toggle-inside-transition': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': 'error',
    },
  },
  {
    files: ['app/components/CustomImage.vue'],
    rules: { 'vue/no-restricted-html-elements': banElements('img') },
  },
  {
    files: ['app/**/*.{ts,vue}', 'shared/**/*.ts'],
    ignores: ['app/lib/gsap.ts'],
    rules: banLibraries([GSAP]),
  },
  {
    files: ['app/**/*.{ts,vue}', 'shared/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[...FRAME_FUNCTIONS, 'useRafFn'].map(name => ({
          name,
          message: RAF_MESSAGE,
        })),
      ],
      ...banProperties(...OTHER_CLOCKS, GSAP_TICKER),
    },
  },
  {
    files: ['app/lib/gsap.ts', 'app/lib/ticker.ts'],
    rules: banProperties(...OTHER_CLOCKS),
  },
  {
    files: ['**/*.test.ts'],
    rules: banProperties(...OTHER_CLOCKS, GSAP_TICKER, ...SWITCHED_OFF_TESTS),
  }
)
