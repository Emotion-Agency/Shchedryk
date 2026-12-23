import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const JOINED = /&[_-]|#\{(&|\$[\w-]+)\}(__|--)/
const LINE_COMMENT = /^\/\//
const WHOLE_COMMENT = /^(\/\/|\/\*.*\*\/$)/
const OPEN_BLOCK_COMMENT = /\/\*(?!.*\*\/)/
const FRACTION = /\.\d+(px|rem|[sdl]?v[wh])\b|\b(rem|vw|vh)\([^)]*\.\d/

const stylesOf = (file, source) => {
  if (!file.endsWith('.vue')) return source.split('\n')
  let isInside = false
  return source.split('\n').map(text => {
    if (/^<style[\s>]/.test(text)) return ((isInside = true), '')
    if (/^<\/style>/.test(text)) return ((isInside = false), '')
    return isInside ? text : ''
  })
}

const linesOf = (file, source) =>
  stylesOf(file, source).map((text, i) => ({ line: i + 1, text: text.trim() }))

export const joinedSelectors = (file, source) =>
  linesOf(file, source).filter(
    ({ text }) => !LINE_COMMENT.test(text) && JOINED.test(text)
  )

export const longComments = (file, source) =>
  linesOf(file, source).filter(
    ({ text }, i, lines) =>
      OPEN_BLOCK_COMMENT.test(text) ||
      (WHOLE_COMMENT.test(text) && WHOLE_COMMENT.test(lines[i - 1]?.text ?? ''))
  )

export const fractionalSizes = (file, source) =>
  linesOf(file, source).filter(
    ({ text }, i, lines) =>
      FRACTION.test(text) && !LINE_COMMENT.test(lines[i - 1]?.text ?? '')
  )

const CHECKS = [
  { find: joinedSelectors, advice: 'write the class name whole, without &' },
  { find: longComments, advice: 'a comment is one line at most' },
  {
    find: fractionalSizes,
    advice: 'round it, or say above what it corrects',
  },
]

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else if (/\.(scss|vue|glsl)$/.test(entry.name)) yield path
  }
}

const report = async root => {
  let found = 0
  for await (const file of walk(join(root, 'app'))) {
    const source = await readFile(file, 'utf8')
    for (const { find, advice } of CHECKS)
      for (const { line, text } of find(file, source)) {
        found++
        console.error(`${relative(root, file)}:${line}  ${text}  (${advice})`)
      }
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  if (await report(root)) process.exit(1)
}
