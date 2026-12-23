import { clamp, smoothstep, lerp, noise2, fbm2, rng } from './math.js'

export const MAP = { minX: -80, minZ: -104, size: 160 }

export const HUTS = [
  { x: -17, z: -1, yaw: 0.45, variant: 0, voice: 'musicbox' },
  { x: 20, z: -2, yaw: -0.5, variant: 1, voice: 'tsymbaly' },
  { x: -35, z: -14, yaw: 0.75, variant: 2, voice: 'cello' },
  { x: 36, z: -17, yaw: -0.8, variant: 0, voice: 'strings' },
  { x: -15, z: -27, yaw: 0.3, variant: 1, voice: 'altos' },
  { x: 20, z: -29, yaw: -0.35, variant: 2, voice: 'sopilka' },
  { x: 3, z: -42, yaw: 0.05, variant: 0, voice: 'sopranos' },
]

export const CHURCH = { x: -29, z: -49, yaw: 0.35, voice: 'bells' }
export const TREE = { x: 2.5, z: -14, height: 15 }
export const WELL = { x: -5.5, z: -5.5, yaw: 0.6 }
export const LAKE = { x: -1, z: 24, rx: 31, rz: 14.5 }

export const MOON_DIR = (() => {
  const d = [0.37, 0.34, -0.865]
  const l = Math.hypot(...d)
  return d.map(v => v / l)
})()

export function lakeD(x, z) {
  const dx = (x - LAKE.x) / LAKE.rx
  const dz = (z - LAKE.z) / LAKE.rz
  const a = Math.atan2(dz, dx)
  const r = Math.hypot(dx, dz)
  const w =
    1 +
    0.07 * Math.sin(3 * a + 1.1) +
    0.05 * Math.sin(5 * a - 0.4) +
    0.025 * Math.sin(9 * a + 2)
  return (r - w) * 17
}

const g2 = (x, z, cx, cz, s) =>
  Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s))

function landH(x, z) {
  let h =
    0.55 +
    0.118 * 5 * Math.log1p(Math.exp((8 - z) / 5)) +
    (fbm2(x * 0.035 + 7, z * 0.035 + 3, 3) - 0.5) * 2.6 +
    (noise2(x * 0.16, z * 0.16) - 0.5) * 0.35
  h += 5.6 * g2(x, z, CHURCH.x, CHURCH.z, 11)
  h += smoothstep(38, 60, z) * 2.2
  const ax = Math.abs(x + 2)
  const side = smoothstep(44, 150, ax)
  h += side * side * 22 * (0.6 + 0.8 * fbm2(x * 0.012 + 40, z * 0.012, 4))
  const back = smoothstep(-80, -420, z) ** 1.35
  if (back > 0) {
    const n = 1 - Math.abs(2 * fbm2(x * 0.0042 + 11.3, z * 0.0042 + 4.7, 6) - 1)
    const n2 = fbm2(x * 0.0016 + 3, z * 0.0016 + 9, 3)
    h += back * (6 + 58 * n * n * (0.55 + 0.9 * n2))
    h += back * 16 * smoothstep(110, 420, ax)
  }
  return h
}

const PADS = []

export function terrainH(x, z) {
  let h = landH(x, z)
  for (const p of PADS) {
    const d2 = (x - p.x) ** 2 + (z - p.z) ** 2
    if (d2 < p.r * p.r * 2.6)
      h = lerp(p.y, h, smoothstep(p.r, p.r * 1.6, Math.sqrt(d2)))
  }
  const d = lakeD(x, z)
  return d > 7 ? h : lerp(-1.1, Math.max(h, 0.35), smoothstep(-2.2, 5.5, d))
}

for (const h of HUTS) PADS.push({ x: h.x, z: h.z, r: 6.2, y: landH(h.x, h.z) })
PADS.push({ x: CHURCH.x, z: CHURCH.z, r: 8, y: landH(CHURCH.x, CHURCH.z) })
PADS.push({ x: TREE.x, z: TREE.z, r: 6, y: landH(TREE.x, TREE.z) })
PADS.push({ x: WELL.x, z: WELL.z, r: 2, y: landH(WELL.x, WELL.z) })
for (const o of [...HUTS, CHURCH, TREE, WELL]) o.y = terrainH(o.x, o.z)

const front = (o, d) => [o.x + Math.sin(o.yaw) * d, o.z + Math.cos(o.yaw) * d]
const sq = [TREE.x - 1, TREE.z + 7.5]

const PATHS = [
  [front(HUTS[0], 6), [-9, 3.4], sq],
  [front(HUTS[1], 6), [10, 1.6], sq],
  [front(HUTS[2], 6), [-22, -9.5], [-11, -9], sq],
  [front(HUTS[3], 6), [24, -11.5], [13, -10], sq],
  [front(HUTS[4], 6), [-7.5, -17], [-6.5, -11], sq],
  [front(HUTS[5], 6), [12, -19], [11, -11], sq],
  [front(HUTS[6], 6), [8, -30], [11, -19]],
  [front(CHURCH, 8), [-24, -34], [-24.5, -22], [-22, -9.5]],
  [sq, [-1, 2], [-3, 9.5]],
]

const SEG = new Float64Array(
  PATHS.flatMap(P =>
    P.slice(1).flatMap(([bx, bz], i) => {
      const [ax, az] = P[i]
      const dx = bx - ax
      const dz = bz - az
      return [ax, az, dx, dz, 1 / (dx * dx + dz * dz)]
    })
  )
)

export function pathD(x, z) {
  let m = 1e18
  for (let i = 0; i < SEG.length; i += 5) {
    const px = x - SEG[i]
    const pz = z - SEG[i + 1]
    const t = clamp((px * SEG[i + 2] + pz * SEG[i + 3]) * SEG[i + 4])
    const ex = px - SEG[i + 2] * t
    const ez = pz - SEG[i + 3] * t
    const d = ex * ex + ez * ez
    if (d < m) m = d
  }
  return Math.sqrt(m)
}

export function scatterForest() {
  const r = rng(20270101)
  const out = []
  const clear = (x, z, pad) => {
    if (lakeD(x, z) < 2.5) return false
    for (const h of [...HUTS, CHURCH])
      if ((x - h.x) ** 2 + (z - h.z) ** 2 < (8.5 + pad) ** 2) return false
    if ((x - TREE.x) ** 2 + (z - TREE.z) ** 2 < 13 ** 2) return false
    return pathD(x, z) > 2.4 + pad
  }
  const near = []
  const spaced = (x, z, d) => {
    for (const t of near)
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < d * d) return false
    return true
  }
  for (const [x, z, s] of [
    [-35, 41, 1.25],
    [-41, 36, 1.0],
    [-30.5, 45, 0.8],
    [36, 39, 1.3],
    [41.5, 34, 1.05],
    [32.5, 44, 0.75],
    [45, 41, 1.35],
    [-46, 43, 1.4],
  ])
    near.push({ x, z, s, lod: 0 })
  for (let k = 0; k < 9000 && near.length < 330; k++) {
    const x = r.range(-85, 85)
    const z = r.range(-96, 50)
    const ax = Math.abs(x)
    const dens =
      Math.max(smoothstep(30, 58, ax), smoothstep(-44, -66, z)) * 0.95 + 0.07
    if (
      r() > dens ||
      (z > 12 && ax < 36) ||
      !clear(x, z, 1) ||
      fbm2(x * 0.05 + 5, z * 0.05, 3) < 0.38
    )
      continue
    const s = r.range(0.55, 1.35)
    if (!spaced(x, z, 2.2 + s * 1.7)) continue
    near.push({ x, z, s, lod: ax < 52 && z > -62 ? 0 : 1 })
  }
  for (const t of near) out.push(t)
  let far = 0
  for (let k = 0; k < 60000 && far < 6500; k++) {
    const a = r.range(-1, 1)
    const z = -40 - 420 * r() ** 1.25
    const x = a * (110 - z * 0.75)
    if (Math.abs(x) < 86 && z > -97) continue
    const h = terrainH(x, z)
    const hx = terrainH(x + 3, z)
    const hz = terrainH(x, z + 3)
    const slope = Math.hypot(hx - h, hz - h) / 3
    if (
      h > 40 + 26 * noise2(x * 0.02, z * 0.02) ||
      slope > 1.05 ||
      fbm2(x * 0.014 + 5, z * 0.014, 4) < 0.44
    )
      continue
    out.push({ x, z, s: r.range(0.75, 1.5), lod: 2 })
    far++
  }
  for (const t of out) {
    t.y = terrainH(t.x, t.z) - 0.15
    t.yaw = r() * 6.2832
    t.seed = r()
    t.variant = r.int(0, 2)
  }
  return out.filter(t => {
    const a = Math.atan2(t.x, 56 - t.z) + 0.29
    const w = 0.135 + 0.07 * (noise2(t.z * 0.09, 3) - 0.5)
    return t.z > -20 || t.z < -150 || Math.abs(a) > w
  })
}
