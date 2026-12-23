import { chooseLeads } from './shown.js'
import { MAP, terrainH } from './world.js'

const COLUMNS = 440
const ROWS = 400
const LINE = COLUMNS + 1
const BLOCK = 32
const SIDE = BLOCK + 1
export const GROUND_VERTEX_BYTES = 16
const QUARTER_PIXEL = 1.5e-4
const TURN = 0.02

const spread = (u, a, b, p) =>
  Math.sign(u) * (a * Math.abs(u) + b * Math.abs(u) ** p)

const X = Array.from({ length: LINE }, (_, i) =>
  spread((i / COLUMNS) * 2 - 1, 78, 520, 5)
)

const Z = Array.from({ length: ROWS + 1 }, (_, j) => {
  const t = j / ROWS
  return t > 0.72
    ? -14 + ((t - 0.72) / 0.28) * 92
    : -14 - spread((0.72 - t) / 0.72, 118, 560, 4)
})

const isOnMap = (x, z) =>
  x > MAP.minX + 5 &&
  x < MAP.minX + MAP.size - 5 &&
  z > MAP.minZ + 5 &&
  z < MAP.minZ + MAP.size - 5

const isPlayground = (lo, hi) =>
  lo[0] < 58 && hi[0] > -58 && lo[2] < 58 && hi[2] > -64

const roughnessAllowed = (x, y, z) =>
  QUARTER_PIXEL *
  Math.hypot(
    Math.max(0, x - 15, -13 - x),
    Math.max(0, 17 - z, z - 62),
    Math.max(3, 8 - y)
  )

const SPLITS = (() => {
  const list = []
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const isUnit = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 2
  const split = (depth, a, b, c) => {
    const m = middle(a, b)
    const hasHalves = !isUnit(c, m)
    const corners = hasHalves
      ? [a, b, c, m, middle(c, a), middle(b, c)]
      : [a, b, c, m, m, m]
    list.push({ depth, corners: corners.map(([i, j]) => j * SIDE + i) })
    if (!hasHalves) return
    split(depth + 1, c, a, m)
    split(depth + 1, b, c, m)
  }
  split(0, [0, 0], [BLOCK, BLOCK], [BLOCK, 0])
  split(0, [BLOCK, BLOCK], [0, 0], [0, BLOCK])
  return new Uint16Array(
    list.sort((p, q) => q.depth - p.depth).flatMap(({ corners }) => corners)
  )
})()

function shape() {
  const count = LINE * (ROWS + 1)
  const vertices = new ArrayBuffer(count * GROUND_VERTEX_BYTES)
  const f = new Float32Array(vertices)
  const s = new Int8Array(vertices)
  const [x, y, z, nx, ny, nz] = Array.from(
    { length: 6 },
    () => new Float32Array(count)
  )
  for (let j = 0, k = 0; j <= ROWS; j++)
    for (let i = 0; i <= COLUMNS; i++, k++) {
      x[k] = f[k * 4] = X[i]
      z[k] = f[k * 4 + 2] = Z[j]
      y[k] = f[k * 4 + 1] = terrainH(X[i], Z[j])
    }
  for (let j = 0, k = 0; j <= ROWS; j++)
    for (let i = 0; i <= COLUMNS; i++, k++) {
      const west = i ? k - 1 : k
      const east = i < COLUMNS ? k + 1 : k
      const north = j ? k - LINE : k
      const south = j < ROWS ? k + LINE : k
      const dx = (y[west] - y[east]) / (x[east] - x[west])
      const dz = (y[north] - y[south]) / (z[south] - z[north])
      const l = 127 / Math.hypot(dx, 1, dz)
      const o = k * GROUND_VERTEX_BYTES + 12
      nx[k] = (s[o] = dx * l) / 127
      ny[k] = (s[o + 1] = l) / 127
      nz[k] = (s[o + 2] = dz * l) / 127
    }
  return { vertices, x, y, z, nx, ny, nz }
}

function buildBlock(I, J, { x, y, z, nx, ny, nz }) {
  const width = Math.min(BLOCK, COLUMNS - I)
  const height = Math.min(BLOCK, ROWS - J)
  const isHere = k => k % SIDE <= width && k < (height + 1) * SIDE
  const vertexOf = k => (J + Math.floor(k / SIDE)) * LINE + I + (k % SIDE)
  const need = new Float32Array(SIDE * SIDE).fill(Infinity)
  const vertex = new Uint32Array(SIDE * SIDE)
  const lo = [1e9, 1e9, 1e9]
  const hi = [-1e9, -1e9, -1e9]
  let isAllOnMap = true
  for (let j = 0; j <= height; j++)
    for (let i = 0; i <= width; i++) {
      const k = j * SIDE + i
      const v = (vertex[k] = vertexOf(k))
      lo[0] = Math.min(lo[0], x[v])
      lo[1] = Math.min(lo[1], y[v])
      lo[2] = Math.min(lo[2], z[v])
      hi[0] = Math.max(hi[0], x[v])
      hi[1] = Math.max(hi[1], y[v])
      hi[2] = Math.max(hi[2], z[v])
      isAllOnMap &&= isOnMap(x[v], z[v])
      if (i > 0 && j > 0 && i < width && j < height) need[k] = 0
    }
  const missed = (at, a, b, c, u, v) => {
    const w = 1 - u - v
    const rise = Math.abs(y[a] * w + y[b] * u + y[c] * v - y[at])
    const miss = rise / roughnessAllowed(x[at], y[at], z[at])
    if (isAllOnMap) return miss
    const dx = nx[a] * w + nx[b] * u + nx[c] * v - nx[at]
    const dy = ny[a] * w + ny[b] * u + ny[c] * v - ny[at]
    const dz = nz[a] * w + nz[b] * u + nz[c] * v - nz[at]
    return Math.max(miss, Math.sqrt(dx * dx + dy * dy + dz * dz) / TURN)
  }
  for (let j = 0; j < height; j++)
    for (let i = j % 2; i < width; i += 2) {
      const k = j * SIDE + i
      const a = vertex[k]
      if (missed(a + 1, a, a + LINE + 1, a + LINE, 1, -1) > 2)
        need[k + 1] = need[k + SIDE] = Infinity
    }
  for (let q = 0; q < SPLITS.length; q += 6) {
    const m = SPLITS[q + 3]
    if (need[m] === Infinity) continue
    if (
      !isHere(SPLITS[q]) ||
      !isHere(SPLITS[q + 1]) ||
      !isHere(SPLITS[q + 2])
    ) {
      need[m] = Infinity
      continue
    }
    const a = vertex[SPLITS[q]]
    const b = vertex[SPLITS[q + 1]]
    const c = vertex[SPLITS[q + 2]]
    const at = vertex[m]
    const bx = x[b] - x[a]
    const bz = z[b] - z[a]
    const cx = x[c] - x[a]
    const cz = z[c] - z[a]
    const mx = x[at] - x[a]
    const mz = z[at] - z[a]
    const area = bx * cz - cx * bz
    const u = (mx * cz - cx * mz) / area
    const v = (bx * mz - mx * bz) / area
    need[m] = Math.max(
      need[m],
      need[SPLITS[q + 4]],
      need[SPLITS[q + 5]],
      missed(at, a, b, c, u, v)
    )
  }
  const smooth = []
  const dense = []
  const add = (list, a, b, c) => {
    if (!isHere(a) || !isHere(b) || !isHere(c)) return
    const [p, q, r] = [vertex[a], vertex[b], vertex[c]]
    if (y[p] >= 0 || y[q] >= 0 || y[r] >= 0) list.push(p, q, r)
  }
  const walk = (a, b, c) => {
    const m = (a + b) / 2
    const isUnit = Math.abs(a - c) === 1 || Math.abs(a - c) === SIDE
    if (!isUnit && need[m] > 1) {
      walk(c, a, m)
      walk(b, c, m)
      return
    }
    const across = a + b - c
    const isCrossed = isUnit && Math.abs(a - b) === SIDE + 1
    if (!isCrossed || !(need[across] > 1)) add(smooth, a, b, c)
    else if (c < across) add(smooth, c - 1, across, c)
    else add(smooth, across, c, c + 1)
  }
  walk(0, SIDE * SIDE - 1, BLOCK)
  walk(SIDE * SIDE - 1, 0, BLOCK * SIDE)
  if (isPlayground(lo, hi))
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const a = j * SIDE + i
        add(dense, a, a + SIDE, a + 1)
        add(dense, a + 1, a + SIDE, a + SIDE + 1)
      }
  lo[1] -= 0.6
  hi[1] += 0.2
  return { lo, hi, smooth, dense, isAllOnMap }
}

export function buildGround() {
  const { vertices, ...points } = shape()
  const blocks = []
  for (let J = Math.floor((ROWS - 1) / BLOCK) * BLOCK; J >= 0; J -= BLOCK)
    for (let I = 0; I < COLUMNS; I += BLOCK)
      blocks.push(buildBlock(I, J, points))
  const whole = new Uint32Array(COLUMNS * ROWS * 6)
  for (let j = 0, q = 0; j < ROWS; j++)
    for (let i = 0; i < COLUMNS; i++) {
      const a = j * LINE + i
      const c = a + LINE
      whole[q++] = a
      whole[q++] = c
      whole[q++] = a + 1
      whole[q++] = a + 1
      whole[q++] = c
      whole[q++] = c + 1
    }
  return {
    vertices: new Uint8Array(vertices),
    count: LINE * (ROWS + 1),
    blocks,
    smooth: chooseLeads(new Uint32Array(blocks.flatMap(b => b.smooth)), false),
    whole,
  }
}
