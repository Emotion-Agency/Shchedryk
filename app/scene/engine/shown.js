import { PLACE_FLOATS, VERTEX_BITS } from './wgsl/placed.js'

export const LOOSE_TRIANGLES = 100
const CELL = 18

function createList(capacity) {
  const indices = new Uint32Array(capacity)
  let size = 0
  let parts = []
  return {
    begin(part) {
      const { lo, hi } = part
      parts.push({ ...part, lo: [...lo], hi: [...hi], from: size, count: 0 })
    },
    widen({ lo, hi }) {
      const part = parts[parts.length - 1]
      part.lo = part.lo.map((v, c) => Math.min(v, lo[c]))
      part.hi = part.hi.map((v, c) => Math.max(v, hi[c]))
    },
    add(a, b, c) {
      indices[size++] = a
      indices[size++] = b
      indices[size++] = c
      parts[parts.length - 1].count += 3
    },
    append(more) {
      indices.set(more, size)
      size += more.length
      return { from: size - more.length, count: more.length }
    },
    take() {
      const taken = parts.filter(part => part.count)
      parts = []
      return taken
    },
    finish: () => indices.slice(0, size),
  }
}

function listGround(list, { blocks, smooth, count }, isSeen) {
  const isNear = new Uint8Array(count)
  for (let q = 0; q < smooth.length; q += 3)
    if (isSeen(smooth[q]))
      isNear[smooth[q]] = isNear[smooth[q + 1]] = isNear[smooth[q + 2]] = 1
  let q = 0
  for (const block of blocks) {
    list.begin({ block, lo: block.lo, hi: block.hi })
    for (const end = q + block.smooth.length; q < end; q += 3) {
      const a = smooth[q]
      const b = smooth[q + 1]
      const c = smooth[q + 2]
      if (block.isAllOnMap || isNear[a] || isNear[b] || isNear[c])
        list.add(a, b, c)
    }
  }
  return list.take().map(part => {
    const { dense } = part.block
    return dense.length ? { ...part, tracked: list.append(dense) } : part
  })
}

function listItem(list, item, k, [from, to], isSeen) {
  const base = (item.place + k) << VERTEX_BITS
  const corner = item.corner + k * item.corners
  const I = item.indices
  for (let q = from; q < to; q += 3)
    if (item.moves || isSeen(corner + I[q]))
      list.add(base | I[q], base | I[q + 1], base | I[q + 2])
}

function listSolids(list, items, look, isSeen) {
  for (const item of items) {
    const range = item.ranges[look]
    if (range[0] === range[1]) continue
    for (let k = 0; k < item.placed; k++) {
      list.begin({ item, ...boxOf(item, k) })
      listItem(list, item, k, range, isSeen)
    }
  }
  return list.take()
}

function listPlants(list, items, isSeen) {
  const cellOf = v => Math.floor(v / CELL)
  const plants = items
    .flatMap(item =>
      item.living.map(({ x, z }, k) => ({
        item,
        k,
        cell: cellOf(x) * 4096 + cellOf(z),
      }))
    )
    .sort((a, b) => a.cell - b.cell || a.item.place - b.item.place)
  plants.forEach(({ item, k, cell }, i) => {
    const last = plants[i - 1]
    const isTogether =
      last?.item === item && last.cell === cell && item.n / 3 <= LOOSE_TRIANGLES
    if (isTogether) list.widen(boxOf(item, k))
    else list.begin({ item, ...boxOf(item, k) })
    listItem(list, item, k, item.ranges.all, isSeen)
  })
  return list.take()
}

function boxOf({ mesh, data, living }, k) {
  const [x, y, z, size] = data.subarray(k * PLACE_FLOATS)
  const { min, max } = mesh
  const top = max[1] * size
  const reach =
    Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[2], max[2])) * size +
    living[k].sway * top * top * 0.003
  return {
    lo: [x - reach, y + min[1] * size, z - reach],
    hi: [x + reach, y + top, z + reach],
  }
}

export function listShown(land, items, looks, isSeen) {
  const list = createList(
    items.reduce((sum, { n, placed }) => sum + n * placed, 0) +
      land.blocks.reduce(
        (sum, { smooth, dense }) => sum + smooth.length + dense.length,
        0
      )
  )
  const solids = items.filter(item => !item.foliage)
  const plants = items.filter(item => item.foliage)
  const ground = listGround(list, land, isSeen)
  const groups = looks.map(look => ({
    look,
    parts: listSolids(list, solids, look, isSeen),
  }))
  groups.push({ look: 'leaf', parts: listPlants(list, plants, isSeen) })
  return { ground, groups, indices: list.finish() }
}

export function isOutside(planes, { lo, hi }) {
  for (const [a, b, c, d] of planes) {
    const x = a > 0 ? hi[0] : lo[0]
    const y = b > 0 ? hi[1] : lo[1]
    const z = c > 0 ? hi[2] : lo[2]
    if (a * x + b * y + c * z + d < 0) return true
  }
  return false
}

export function chooseLeads(indices, isShared) {
  const I = indices.slice()
  const led = new Uint8Array(I.reduce((a, b) => (a > b ? a : b), 0) + 1)
  const sign = isShared ? 1 : -1
  for (let q = 0; q < I.length; q += 3) {
    const a = I[q]
    const b = I[q + 1]
    const c = I[q + 2]
    const [forA, forB, forC] = [led[a] * sign, led[b] * sign, led[c] * sign]
    if (forB > forA && forB >= forC) {
      I[q] = b
      I[q + 1] = c
      I[q + 2] = a
    } else if (forC > forA) {
      I[q] = c
      I[q + 1] = a
      I[q + 2] = b
    }
    led[I[q]]++
  }
  return I
}
