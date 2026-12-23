import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

const BUILT_PACKAGES = '.output/server/node_modules'
const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info']

const run = promisify(execFile)

const pnpmJson = async (...args) => {
  const options = { maxBuffer: 2 ** 28 }
  const { stdout } = await run('pnpm', args, options).catch(failure => failure)
  const start = stdout?.search(/^\{/m) ?? -1
  if (start < 0) {
    throw new Error(`pnpm ${args[0]}: ${stdout?.trim() || 'no answer'}`)
  }
  const answer = JSON.parse(stdout.slice(start))
  if (answer.error) throw new Error(answer.error.message ?? answer.error.code)
  return answer
}

const fetchJson = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`${response.status} from ${url}`)
  return response.json()
}

const table = (titles, rows) => {
  const line = cells => `| ${cells.join(' | ')} |`
  return [titles, titles.map(() => '---'), ...rows].map(line).join('\n')
}

const majorOf = version => Number(String(version).match(/\d+/)?.[0])

const newestPerMajor = ranges => {
  const newestFirst = [...new Set(ranges)].sort((a, b) =>
    b.localeCompare(a, 'en', { numeric: true })
  )
  return [...Map.groupBy(newestFirst, majorOf).values()]
    .map(([newest]) => newest)
    .join(', ')
}

const manifest = JSON.parse(await readFile('package.json', 'utf8'))

const lockfileDate = async () => {
  const log = ['log', '-1', '--format=%cs', '--', 'pnpm-lock.yaml']
  const { stdout } = await run('git', log).catch(() => ({ stdout: '' }))
  return stdout.trim() || 'a date git does not know'
}

const packages = async () => {
  const behind = Object.entries(await pnpmJson('outdated', '--format', 'json'))
  const rows = behind
    .filter(([, { wanted, current = wanted, latest }]) => current !== latest)
    .map(([name, { wanted, current = wanted, latest }]) => [
      name,
      current,
      latest,
      majorOf(current) === majorOf(latest) ? '' : 'new major',
    ])
  const pnpm = manifest.packageManager.replace('pnpm@', '')
  const { version } = await fetchJson('https://registry.npmjs.org/pnpm/latest')
  rows.push([
    'pnpm',
    pnpm,
    version,
    majorOf(pnpm) < majorOf(version) ? 'new major' : '',
  ])
  return [
    `The lockfile was last committed on ${await lockfileDate()}.`,
    table(['Package', 'Here', 'Latest', ''], rows),
  ]
}

const describeVulnerable = ([name, found]) => {
  const severities = found.map(({ severity }) => SEVERITIES.indexOf(severity))
  const [{ version, paths }] = found[0].findings
  return {
    name,
    version,
    count: found.length,
    worst: Math.min(...severities),
    fixes: newestPerMajor(found.map(item => item.patched_versions)),
    path: paths[0].replace(/^\.>/, '').replaceAll('>', ' > '),
  }
}

const vulnerabilities = async () => {
  const { advisories, metadata } = await pnpmJson('audit', '--json')
  const isBuilt = existsSync(BUILT_PACKAGES)
  const inServer = name =>
    existsSync(`${BUILT_PACKAGES}/${name}`) ? 'yes' : 'no'

  const byPackage = Object.groupBy(
    Object.values(advisories),
    ({ module_name }) => module_name
  )
  const rows = Object.entries(byPackage)
    .map(describeVulnerable)
    .sort((a, b) => a.worst - b.worst || b.count - a.count)
    .map(({ name, version, count, worst, fixes, path }) => [
      name,
      version,
      `${count}, worst ${SEVERITIES[worst]}`,
      fixes,
      isBuilt ? inServer(name) : '?',
      path,
    ])

  const titles = [
    'Package',
    'Here',
    'Found',
    'Fixed in',
    'In the server',
    'Through',
  ]
  return [
    Object.entries(metadata.vulnerabilities)
      .map(([severity, count]) => `${severity} ${count}`)
      .join(', '),
    isBuilt ? '' : 'Run `pnpm build` to learn which of them reach the server.',
    rows.length ? table(titles, rows) : '',
  ]
}

const node = async () => {
  const releases = await fetchJson('https://nodejs.org/dist/index.json')
  const lts = releases.find(release => release.lts)
  const versionInDocs = async file =>
    (await readFile(file, 'utf8')).match(/Node (\d+(?:\.\d+)*)/)?.[1] ??
    'not named'
  const rows = [
    ['.nvmrc', (await readFile('.nvmrc', 'utf8')).trim()],
    ['package.json, engines', manifest.engines.node],
    ['@types/node', manifest.devDependencies['@types/node']],
    ['README.md', await versionInDocs('README.md')],
    ['this shell', process.versions.node],
  ].map(([place, version]) => [
    place,
    version,
    majorOf(version) === majorOf(lts.version) ? '' : 'differs',
  ])
  return [
    `The LTS is ${lts.version} (${lts.lts}, ${lts.date}).`,
    table(['Where', 'Version', ''], rows),
  ]
}

const SECTIONS = {
  Packages: packages,
  'Known vulnerabilities': vulnerabilities,
  Node: node,
}

const reports = await Promise.all(
  Object.entries(SECTIONS).map(async ([title, collect]) => {
    const body = await collect().catch(error => [
      `Not checked: ${error.message}`,
    ])
    return [`## ${title}`, ...body.filter(Boolean)].join('\n\n')
  })
)

console.log(reports.join('\n\n'))
