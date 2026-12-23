import { Geo, MAT } from './geo.js'
import { clamp, lerp, smoothstep, noise2, rng, trs } from './math.js'
import {
  TREE,
  LAKE,
  HUTS,
  scatterForest,
  terrainH,
  lakeD,
  pathD,
} from './world.js'

const GOLDEN = 2.39996
const TAU = Math.PI * 2

function put(g, x, y, z, nx, ny, nz, mat, ao, snow = 0, aux = 0) {
  const l = Math.hypot(nx, ny, nz) || 1
  g.p.push(x, y, z)
  g.n.push(nx / l, ny / l, nz / l)
  g.a.push(mat, clamp(ao) * 255, clamp(snow) * 255, aux)
  return g.p.length / 3 - 1
}

const arc = (b, t) => b.slope * t - b.droop * t * t + b.lift * t * t * t

const along = (b, t) => {
  const u = b.r0 + b.len * t
  const v = b.bend * b.len * t * t
  const c = Math.cos(b.az)
  const s = Math.sin(b.az)
  return [c * u - s * v, b.y + b.len * arc(b, t), s * u + c * v]
}

const leaf = t =>
  Math.min(1, t * 4 + 0.12) * Math.pow(Math.max(0, 1.04 - t), 0.6)

function bough(g, r, b, q) {
  const ox = Math.cos(b.az)
  const oz = Math.sin(b.az)
  const sx = -oz
  const sz = ox
  const shade = t => b.ao * lerp(0.26, 1, smoothstep(0, 0.8, t))
  const twig = (A, dx, dy, dz, len, hw, ao, frost) => {
    const roll = r.range(-0.9, 0.9)
    const hl = Math.hypot(dx, dz) || 1
    const cr = Math.cos(roll)
    const wx = (-dz / hl) * cr
    const wy = Math.sin(roll)
    const wz = (dx / hl) * cr
    const nx = ox * 0.6 + dx * 0.4 + r.range(-0.12, 0.12)
    const ny = 0.5 + dy * 0.2
    const nz = oz * 0.6 + dz * 0.4 + r.range(-0.12, 0.12)
    for (let j = 0; j < q.barbs; j++) {
      const f = j / q.barbs
      const s0 = f * 0.88 * len
      const s1 = Math.min(1, (j + 1.75) / q.barbs) * len
      const h = hw * (1 - 0.5 * f) * r.range(0.8, 1.2)
      const sag = (0.12 * s1 * s1) / len
      const a0 = ao * lerp(0.6, 0.9, f)
      const k = put(
        g,
        A[0] + dx * s0 - wx * h,
        A[1] + dy * s0 - wy * h,
        A[2] + dz * s0 - wz * h,
        nx - wx * 0.4,
        ny - wy * 0.4,
        nz - wz * 0.4,
        MAT.NEEDLE,
        a0,
        frost
      )
      put(
        g,
        A[0] + dx * s1,
        A[1] + dy * s1 - sag,
        A[2] + dz * s1,
        nx,
        ny,
        nz,
        MAT.NEEDLE,
        ao,
        frost * 0.7
      )
      put(
        g,
        A[0] + dx * s0 + wx * h,
        A[1] + dy * s0 + wy * h,
        A[2] + dz * s0 + wz * h,
        nx + wx * 0.4,
        ny + wy * 0.4,
        nz + wz * 0.4,
        MAT.NEEDLE,
        a0,
        frost
      )
      g.i.push(k, k + 1, k + 2)
    }
  }
  for (let k = 0; k < q.twigs; k++)
    for (const s of [-1, 1]) {
      const t = clamp(
        0.1 + (0.88 * (k + 0.5 + s * 0.2 + r.range(-0.2, 0.2))) / q.twigs
      )
      const len = b.width * leaf(t) * r.range(0.9, 1.35) + 0.06
      const phi = lerp(1.1, 0.55, t) + r.range(-0.12, 0.12)
      const tilt = r.range(0.25, 0.75)
      const slope = b.slope - 2 * b.droop * t + 3 * b.lift * t * t
      const tl = Math.hypot(1, slope)
      const c = Math.cos(phi) / tl
      const n = Math.sin(phi)
      const cs = Math.cos(tilt) * s * n
      twig(
        along(b, t),
        ox * c + sx * cs,
        slope * c - Math.sin(tilt) * n,
        oz * c + sz * cs,
        len,
        q.blade * (0.55 + 0.45 * leaf(t)),
        shade(t + 0.1),
        q.frost ?? 0.3
      )
    }
  {
    const A = along(b, 0.84)
    const B = along(b, 1)
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
    const l = Math.hypot(...d)
    twig(
      A,
      d[0] / l,
      d[1] / l,
      d[2] / l,
      l + 0.1 + b.width * 0.2,
      q.blade * 0.85,
      b.ao,
      0.2
    )
  }
  for (let k = 0; k < q.fringe; k++) {
    const t = 0.2 + (0.72 * (k + r())) / q.fringe
    const a = r() * TAU
    twig(
      along(b, t),
      Math.cos(a) * 0.35,
      -0.9,
      Math.sin(a) * 0.35,
      b.width * leaf(t) * r.range(0.5, 0.85) + 0.06,
      q.blade * 0.8,
      shade(t) * 0.6,
      0
    )
  }
  if (b.snow < 0.05) return
  const { rows, cols, pinch = 0.8 } = q
  const P = []
  for (let i = 0; i <= rows; i++) {
    const e = i / rows
    const t = 0.06 + 0.9 * e
    const A = along(b, t)
    const cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(2 * e - 1), 4)))
    const lobe = i % 2
    const row = []
    for (let j = 0; j <= cols; j++) {
      const v = (2 * j) / cols - 1
      const av = Math.abs(v)
      const w =
        (b.width *
          (q.cover ?? 0.44) *
          Math.sqrt(b.snow) *
          leaf(t) *
          (lobe ? r.range(1.0, 1.25) : pinch * r.range(0.88, 1.12)) +
          0.03) *
        cap
      const h =
        Math.min(0.26, 0.07 + 0.46 * b.width * leaf(t)) *
        b.snow *
        cap *
        (lobe ? 1.12 : pinch)
      const fwd = lobe * av * w * 0.25
      row.push([
        A[0] + sx * v * w + ox * fwd,
        A[1] +
          0.02 +
          h * (1 - av * av * av) -
          w * 0.42 * av * av -
          0.3 * h * av * av,
        A[2] + sz * v * w + oz * fwd,
      ])
    }
    P.push(row)
  }
  const k0 = g.p.length / 3
  const W = cols + 1
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      const a = P[Math.max(0, i - 1)][j]
      const c = P[Math.min(rows, i + 1)][j]
      const d = P[i][Math.max(0, j - 1)]
      const e = P[i][Math.min(cols, j + 1)]
      const p = P[i][j]
      const ux = c[0] - a[0]
      const uy = c[1] - a[1]
      const uz = c[2] - a[2]
      const vx = e[0] - d[0]
      const vy = e[1] - d[1]
      const vz = e[2] - d[2]
      const nx = vy * uz - vz * uy
      const ny = vz * ux - vx * uz
      const nz = vx * uy - vy * ux
      const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1)
      const v = Math.abs((2 * j) / cols - 1)
      put(
        g,
        p[0],
        p[1],
        p[2],
        nx / l + ox * 0.2,
        ny / l,
        nz / l + oz * 0.2,
        MAT.SNOW,
        lerp(shade(i / rows + 0.2), 1, 0.3) *
          (1 - 0.4 * v * v) *
          (i % 2 ? 1 : 0.88)
      )
    }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = k0 + i * W + j
      g.i.push(a, a + W, a + W + 1, a, a + W + 1, a + 1)
    }
}

const crown = (h, e = 0.88) =>
  Math.pow(Math.max(0, 1 - h), e) * (1 - 0.2 * Math.exp(-h * 12))

function skirts(
  g,
  r,
  { H, R, y0, n, rays, ao = 1, snow = 1, k = 1, foot = 1 }
) {
  for (let i = 0; i < n; i++) {
    const h = (i + (i && i < n - 1 ? r.range(-0.25, 0.25) : 0)) / n
    const step = (H - y0) / n
    const y = y0 + (H - y0) * Math.pow(h, 0.94)
    const last = i === n - 1
    const rad = R * crown(h * 0.95) * k * (last ? 0.8 : r.range(0.82, 1.16))
    const top = last ? H : Math.min(H, y + step * 1.5)
    const ph = r() * TAU
    const k0 = g.p.length / 3
    const m = rays * 2
    const o = ao * lerp(foot, 1, Math.min(1, h * 1.5))
    put(
      g,
      0,
      top,
      0,
      0,
      1,
      0,
      MAT.NEEDLE,
      last ? 1 : o * 0.55,
      last ? snow * 0.5 : snow
    )
    for (let j = 0; j < m; j++) {
      const a = ph + ((j + r.range(-0.3, 0.3)) / m) * TAU
      const out = j % 2 === 0
      const q = rad * (out ? r.range(0.9, 1.3) : r.range(0.48, 0.7))
      const c = Math.cos(a)
      const s = Math.sin(a)
      put(
        g,
        c * q,
        y + (out ? -r.range(0.0, 0.3) : r.range(0.1, 0.35)) * step,
        s * q,
        c,
        out ? 0.5 : 0.8,
        s,
        MAT.NEEDLE,
        o * (out ? 1 : 0.6),
        snow * (out ? 0 : 0.16)
      )
    }
    for (let j = 0; j < m; j++) g.i.push(k0, k0 + 1 + ((j + 1) % m), k0 + 1 + j)
  }
}

const VARIANTS = [
  { seed: 11, H: 12.4, R: 2.35, y0: 0.7, snow: 1.0, slope: 0 },
  { seed: 23, H: 14.8, R: 2.45, y0: 1.1, snow: 0.85, slope: -0.05 },
  { seed: 37, H: 10.2, R: 2.2, y0: 0.5, snow: 1.15, slope: 0.06 },
]

const DETAIL = [
  {
    gap: 0.37,
    per: 6.6,
    q: { twigs: 6, barbs: 2, rows: 4, cols: 4, fringe: 4, blade: 0.085 },
  },
  {
    gap: 0.52,
    per: 5.4,
    q: { twigs: 3, barbs: 1, rows: 3, cols: 2, fringe: 2, blade: 0.15 },
  },
  {
    gap: 0.86,
    per: 4.4,
    q: { twigs: 2, barbs: 1, rows: 2, cols: 2, fringe: 0, blade: 0.24 },
  },
]

function whorls(r, v, { gap, per }) {
  const { H, R, y0 } = v
  const list = []
  let a = r() * TAU
  for (let y = y0; y < H * (v.bare ?? 0.965);) {
    const h = (y - y0) / (H - y0)
    const n = Math.max(3, Math.round(per * (1 - 0.35 * h)))
    for (let k = 0; k < n; k++) {
      a += GOLDEN
      const wild = v.even
        ? 1
        : 0.78 +
          0.45 * noise2(Math.cos(a) * 1.4 + v.seed, Math.sin(a) * 1.4 + h * 7)
      const len =
        R *
          crown(h, v.taper) *
          wild *
          (v.even ? r.range(0.92, 1.06) : r.range(0.8, 1.12)) +
        0.04 +
        0.08 * (1 - h)
      if (!v.even && r() < 0.05) continue
      list.push({
        y: y + r.range(-0.2, 0.2) * gap,
        az: a,
        len,
        bend: r.range(-0.14, 0.14),
        slope: lerp(0.06, v.rise ?? 0.72, h) + v.slope + r.range(-0.08, 0.08),
        droop: lerp(0.95, 0.5, h),
        lift: lerp(0.66, 0.2, h),
        width: Math.min(
          v.wide ?? 0.7,
          0.1 * Math.min(1, (1 - h) * 5) + len * 0.32
        ),
        ao: lerp(0.62, 1, Math.min(1, h * 1.6)),
        snow: v.even && r() < 0.45 ? 0 : v.snow * r.range(0.6, 1.2),
        r0: 0.02,
        h,
      })
    }
    y += gap * lerp(1, 0.55, h)
  }
  return list.sort((p, s) => Math.sin(s.az) * s.len - Math.sin(p.az) * p.len)
}

function spruce(v, lod, detail = DETAIL[lod]) {
  const g = new Geo()
  const r = rng(v.seed)
  const { H, R, y0 } = v
  if (!detail) {
    skirts(g, r, {
      H,
      R: R * 0.8,
      y0: y0 * 0.8,
      n: lod === 3 ? 6 : 4,
      rays: lod === 3 ? 5 : 4,
      foot: 0.45,
      snow: 0.5,
    })
    return { mesh: g.build() }
  }
  const list = whorls(r, v, detail)
  for (const b of list) bough(g, r, b, detail.q)
  skirts(g, r, {
    H: H * 0.93,
    R,
    y0: y0 + 0.2,
    n: lod ? 6 : 9,
    rays: lod ? 4 : 5,
    ao: 0.3,
    snow: 0,
    k: lod ? 0.22 : 0.3,
  })
  g.set(MAT.BARK, { ao: 120, snow: 30 })
    .cyl([0, -0.4, 0], [0, H * 0.7, 0], H * 0.0125, H * 0.004, lod ? 3 : 7, {
      caps: false,
    })
    .cyl([0, H * 0.7, 0], [0, H, 0], H * 0.004, 0.012, 3, { caps: false })
  if (v.even)
    for (let i = 0; i < 26; i++) {
      const y = lerp(H * 0.925, H - 0.18, i / 25)
      const a = i * GOLDEN
      const c = Math.cos(a)
      const s = Math.sin(a)
      const q = lerp(0.17, 0.07, i / 25)
      const k = put(
        g,
        -s * 0.03,
        y - 0.05,
        c * 0.03,
        c,
        0.4,
        s,
        MAT.NEEDLE,
        0.8,
        0.4
      )
      put(g, c * q, y + 0.13, s * q, c, 0.6, s, MAT.NEEDLE, 1, 0.3)
      put(g, s * 0.03, y - 0.05, -c * 0.03, c, 0.4, s, MAT.NEEDLE, 0.8, 0.4)
      g.i.push(k, k + 1, k + 2)
    }
  return { mesh: g.build(), list }
}

function stalk(g, a, b, wa, wb, mat, ao, snow, dir) {
  const c = Math.cos(dir)
  const s = Math.sin(dir)
  const k = g.p.length / 3
  for (const [p, w, o] of [
    [a, wa, ao * 0.6],
    [b, wb, ao],
  ])
    for (const e of [-1, 1])
      put(
        g,
        p[0] + c * w * e,
        p[1],
        p[2] + s * w * e,
        c * e * 0.5 - s,
        0.5,
        s * e * 0.5 + c,
        mat,
        o,
        snow
      )
  g.i.push(k, k + 1, k + 3, k, k + 3, k + 2)
}

function reeds(seed, n, spread) {
  const g = new Geo()
  const r = rng(seed)
  for (let k = 0; k < n; k++) {
    const a = r() * TAU
    const q = spread * Math.sqrt(r())
    const x = Math.cos(a) * q
    const z = Math.sin(a) * q * 0.7
    const H = r.range(1.1, 2.3) * (1 - (0.3 * q) / spread)
    const lx = 0.1 + r.range(-0.12, 0.2)
    const lz = r.range(-0.12, 0.12)
    const dir = r.range(-0.7, 0.7)
    const at = t => [x + lx * H * t * t, H * t - 0.25, z + lz * H * t * t]
    stalk(g, at(0), at(0.55), 0.017, 0.014, MAT.STRAW, 0.8, 0, dir)
    stalk(g, at(0.55), at(1), 0.014, 0.008, MAT.STRAW, 1, 0, dir)
    for (let i = r.int(1, 3); i > 0; i--) {
      const A = at(r.range(0.25, 0.7))
      const s = r() < 0.5 ? -1 : 1
      const l = r.range(0.3, 0.6)
      const B = [A[0] + s * l * 0.5, A[1] + l * 0.6, A[2] + r.range(-0.1, 0.1)]
      const C = [B[0] + s * l * 0.5, B[1] - l * r.range(0.1, 0.5), B[2]]
      stalk(g, A, B, 0.012, 0.024, MAT.STRAW, 1, 0.1, dir)
      stalk(g, B, C, 0.024, 0.002, MAT.STRAW, 1, 0.3, dir)
    }
    if (r() < 0.8) {
      const A = at(0.94)
      const l = r.range(0.22, 0.36)
      const m = [A[0] + 0.06, A[1] + l * 0.55, A[2]]
      const e = [m[0] + 0.12, m[1] + l * 0.15, m[2]]
      stalk(g, A, m, 0.012, 0.05, MAT.STRAW, 1, 0.35, dir)
      stalk(g, m, e, 0.05, 0.004, MAT.STRAW, 1, 0.55, dir)
    }
  }
  return g.build()
}

function bush(seed, H, berries) {
  const g = new Geo()
  const r = rng(seed)
  const grow = (p, a, e, len, w, depth) => {
    const d = [
      Math.cos(a) * Math.cos(e),
      Math.sin(e),
      Math.sin(a) * Math.cos(e),
    ]
    const q = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len]
    stalk(
      g,
      p,
      q,
      w,
      w * 0.62,
      MAT.BARK,
      0.9,
      depth ? 0.42 : 0.2,
      r.range(-0.6, 0.6)
    )
    if (depth < 3)
      for (let k = depth ? 2 : 3; k > 0; k--)
        grow(
          q,
          a + r.range(-0.9, 0.9),
          clamp(e + r.range(-0.5, 0.45), 0.15, 1.5),
          len * r.range(0.55, 0.85),
          w * 0.6,
          depth + 1
        )
    else if (r() < berries) {
      const s = r.range(0.05, 0.085)
      const y = q[1] - s
      const k = g.p.length / 3
      for (const [x, h, z] of [
        [0, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
        [-1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ])
        put(
          g,
          q[0] + x * s,
          y + h * s,
          q[2] + z * s,
          x,
          h,
          z,
          MAT.PAINT_RED,
          h < 0 ? 0.6 : 1,
          h > 0 ? 0.9 : 0
        )
      for (let i = 0; i < 4; i++) {
        const A = k + 1 + i
        const B = k + 1 + ((i + 1) % 4)
        g.i.push(k, A, B, k + 5, B, A)
      }
    }
  }
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + r.range(-0.4, 0.4)
    grow(
      [Math.cos(a) * 0.1, -0.2, Math.sin(a) * 0.1],
      a,
      r.range(0.75, 1.35),
      H * r.range(0.3, 0.42),
      0.03,
      0
    )
  }
  return g.build()
}

function addShore(scene, density) {
  const r = rng(77)
  const out = { reedA: [], reedB: [], bush: [], kalyna: [], young: [] }
  const spot = (a, d) => {
    let lo = 0.5
    let hi = 2.2
    for (let i = 0; i < 18; i++) {
      const k = (lo + hi) / 2
      lakeD(
        LAKE.x + Math.cos(a) * LAKE.rx * k,
        LAKE.z + Math.sin(a) * LAKE.rz * k
      ) < d
        ? (lo = k)
        : (hi = k)
    }
    return [
      LAKE.x + Math.cos(a) * LAKE.rx * lo,
      LAKE.z + Math.sin(a) * LAKE.rz * lo,
    ]
  }
  const free = (x, z, pad) =>
    pathD(x, z) > 1.8 + pad &&
    HUTS.every(h => Math.hypot(x - h.x, z - h.z) > 7.5 + pad)
  const plant = (list, x, z, s, sway, up = 0) =>
    list.push({
      x,
      y: Math.max(terrainH(x, z), 0) + up,
      z,
      s,
      yaw: r.range(-0.6, 0.6),
      seed: r(),
      sway,
    })
  for (let k = 0; k < 420 * density; k++) {
    const a = r() * TAU
    const patch = noise2(Math.cos(a) * 3.1 + 9, Math.sin(a) * 3.1 + 4)
    const north = Math.sin(a) < -0.3
    if (patch < 0.46 || (north && r() > smoothstep(0.5, 0.75, patch) * 0.6))
      continue
    const [x, z] = spot(a, r.range(0.2, 2.6))
    if (free(x, z, 0.8))
      plant(
        r() < 0.4 ? out.reedA : out.reedB,
        x,
        z,
        r.range(0.55, 1.1) * (north ? r.range(0.6, 1) : 1),
        6
      )
  }
  for (let k = 0; k < 190 * density; k++) {
    const a = r() * TAU
    const [x, z] = spot(a, r.range(4, 10))
    if (!free(x, z, 1.5) || noise2(x * 0.16 + 3, z * 0.16) < 0.45) continue
    const c = r()
    if (c < 0.4) plant(out.bush, x, z, r.range(0.7, 1.2), 2)
    else if (c < 0.62) plant(out.kalyna, x, z, r.range(0.8, 1.15), 2)
    else plant(out.young, x, z, r.range(0.16, 0.3), 0, -0.1)
  }
  scene.add(reeds(3, 26, 1.1), out.reedA, { views: 'mrs', label: 'reeds' })
  scene.add(reeds(8, 13, 0.9), out.reedB, { views: 'mrs', label: 'reeds' })
  scene.add(bush(4, 1.9, 0), out.bush, {
    views: 'ms',
    label: 'bush',
    foliage: true,
  })
  scene.add(bush(9, 2.1, 0.5), out.kalyna, { views: 'ms', label: 'kalyna' })
  scene.add(spruce({ ...VARIANTS[2], y0: 0.2, R: 3 }, 1).mesh, out.young, {
    views: 'ms',
    label: 'young',
    foliage: true,
  })
}

export function addForest(scene, { density = 1 } = {}) {
  addShore(scene, density)
  const bins = VARIANTS.map(() => [[], [], [], [], []])
  const all = scatterForest()
  const light = density < 1 ? 1 : 0
  for (const [x, z, s, variant] of [
    [-17, 43.6, 0.95, 2],
    [18, 44.2, 0.9, 0],
  ])
    all.push({
      x,
      z,
      s,
      variant,
      lod: 0,
      y: terrainH(x, z) - 0.15,
      yaw: x,
      seed: 0.3,
    })
  for (const t of all) {
    const d = Math.hypot(t.x, t.z - 30)
    const seen = Math.abs(t.x) < 0.75 * (60 - t.z) + 5
    if (t.lod === 2) {
      if (t.seed <= density)
        bins[t.variant][d < 235 ? 3 : 4].push({
          ...t,
          d,
          s: t.s * lerp(0.78, 1.2, noise2(t.x * 0.045, t.z * 0.045)),
        })
    } else
      bins[t.variant][
        d < 62 && seen
          ? light
          : d < 50 || (d < (light ? 92 : 118) && seen)
            ? 1
            : 2
      ].push({ ...t, d, sway: 1 })
  }
  VARIANTS.forEach((v, k) => {
    const m = [0, 1, 2, 3, 4].map(l => spruce(v, l).mesh)
    const mirror = [2, 3, 3, 4, 4]
    bins[k].forEach((list, l) => {
      if (!list.length) return
      list.sort((a, b) => a.d - b.d)
      const own = mirror[l] === l
      scene.add(m[l], list, {
        views: own ? 'mr' : l < 3 ? 'mst' : 'm',
        label: 'spruce' + l,
        foliage: true,
      })
      if (!own)
        scene.add(m[mirror[l]], list, {
          views: 'r',
          label: 'spruce' + l + 'r',
          foliage: true,
        })
    })
  })
}

const BULB_SETS = 5

function garland(r, tips, v, turns, count) {
  const anchors = []
  let a = 1.2
  const span = y => crown((y - v.y0) / (v.H - v.y0), v.taper) * v.R
  for (let y = v.y0 - 0.35; y < v.H - 0.55;) {
    const rad = Math.max(0.25, span(y))
    const step = clamp(0.95 / rad, 0.3, 1.1)
    let best = null
    let bd = 0.5
    for (const t of tips) {
      let da = Math.abs((t.az - a) % TAU)
      da = Math.min(da, TAU - da)
      const d = da * rad * 0.8 + Math.abs(t.p[1] + 0.1 - y)
      if (d < bd) {
        bd = d
        best = t
      }
    }
    anchors.push(
      best
        ? [best.p[0] * 0.98, best.p[1] + 0.09, best.p[2] * 0.98]
        : [Math.cos(a) * rad * 0.92, y, Math.sin(a) * rad * 0.92]
    )
    a += step
    y += ((((v.H - v.y0) / turns) * step) / TAU) * lerp(1.12, 0.8, y / v.H)
  }
  const line = []
  const L = [0]
  for (let i = 0; i < anchors.length - 1; i++) {
    const A = anchors[i]
    const B = anchors[i + 1]
    const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])
    const sag = d * r.range(0.16, 0.36)
    for (let k = 0; k < 8; k++) {
      const t = k / 8
      const m = 4 * t * (1 - t)
      const out = 1 + 0.05 * m
      line.push([
        lerp(A[0], B[0], t) * out,
        lerp(A[1], B[1], t) - sag * m,
        lerp(A[2], B[2], t) * out,
      ])
    }
  }
  for (let i = 1; i < line.length; i++)
    L.push(
      L[i - 1] +
        Math.hypot(
          line[i][0] - line[i - 1][0],
          line[i][1] - line[i - 1][1],
          line[i][2] - line[i - 1][2]
        )
    )
  const pts = []
  for (let k = 0, i = 0; k < count; k++) {
    const s = ((k + 0.5) / count) * L[L.length - 1]
    while (L[i + 1] < s) i++
    const t = (s - L[i]) / (L[i + 1] - L[i])
    pts.push([0, 1, 2].map(d => lerp(line[i][d], line[i + 1][d], t)))
  }
  return pts
}

const facing = (p, yaw, pitch = 0, roll = 0, s = 1) =>
  trs(p, yaw, s, pitch, roll)

const outYaw = p => Math.atan2(p[0], p[2])

function straw(g, a, b, w) {
  g.cyl(a, b, w, w * 0.8, 3, { caps: false })
}

function strawStar(g, R, rays) {
  for (let k = 0; k < rays; k++) {
    const a = (k / rays) * TAU
    const l = R * (k % 2 ? 0.72 : 1)
    const c = Math.cos(a)
    const s = Math.sin(a)
    const w = R * 0.085
    const m = l * 0.62
    g.tri(
      [c * R * 0.12, s * R * 0.12, 0.015],
      [c * m + s * w, s * m - c * w, 0],
      [c * l, s * l, 0]
    )
    g.tri(
      [c * R * 0.12, s * R * 0.12, 0.015],
      [c * l, s * l, 0],
      [c * m - s * w, s * m + c * w, 0]
    )
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU
    const b = a + TAU / 8
    const q = R * 0.36
    const p = R * 0.3
    g.quad(
      [Math.cos(a) * p, Math.sin(a) * p, 0.02],
      [Math.cos(b) * p, Math.sin(b) * p, 0.02],
      [Math.cos(b) * q, Math.sin(b) * q, 0.02],
      [Math.cos(a) * q, Math.sin(a) * q, 0.02]
    )
  }
}

function pavuk(g, R, w) {
  const oct = (c, q) => {
    const E = [0, 1, 2, 3].map(k => [
      c[0] + Math.cos((k * TAU) / 4) * q,
      c[1],
      c[2] + Math.sin((k * TAU) / 4) * q,
    ])
    const T = [c[0], c[1] + q * 1.15, c[2]]
    const B = [c[0], c[1] - q * 1.15, c[2]]
    for (let k = 0; k < 4; k++) {
      straw(g, E[k], E[(k + 1) % 4], w)
      straw(g, E[k], T, w)
      straw(g, E[k], B, w)
    }
    return [...E, B]
  }
  for (const c of oct([0, 0, 0], R))
    oct([c[0], c[1] - R * 0.52, c[2]], R * 0.36)
}

function bow(g, s) {
  for (const e of [-1, 1]) {
    g.quad(
      [0, -0.12 * s, 0.02],
      [e * 0.55 * s, -0.26 * s, 0.1 * s],
      [e * 0.62 * s, 0.3 * s, 0.1 * s],
      [0, 0.12 * s, 0.02]
    )
    g.quad(
      [e * 0.55 * s, -0.26 * s, 0.1 * s],
      [e * 0.08 * s, -0.1 * s, 0.24 * s],
      [e * 0.08 * s, 0.12 * s, 0.24 * s],
      [e * 0.62 * s, 0.3 * s, 0.1 * s]
    )
    g.quad(
      [0, 0, 0.08 * s],
      [e * 0.2 * s, 0, 0.08 * s],
      [e * 0.5 * s, -1.15 * s, 0.05 * s],
      [e * 0.24 * s, -1.2 * s, 0.05 * s]
    )
  }
  g.box([0, 0, 0.16 * s], [0.2 * s, 0.22 * s, 0.16 * s], 0.05 * s)
}

function present(g, x, z, yaw, w, h, d, mat, aux, band) {
  g.push(trs([x, 0.04, z], yaw))
    .set(mat, { aux, ao: 235 })
    .box([0, h / 2, 0], [w, h, d], 0.025)
    .box([0, h - 0.045, 0], [w + 0.03, 0.09, d + 0.03], 0.015)
  g.set(band)
    .box([0, h / 2, 0], [0.09, h + 0.012, d + 0.045])
    .box([0, h / 2, 0], [w + 0.045, h + 0.012, 0.09])
    .push(trs([0, h + 0.09, 0], 0.5, 0.26))
  bow(g, 0.8)
  g.pop().pop()
}

function bench(g, R) {
  const S = 8
  const L = 2 * R * Math.tan(Math.PI / S)
  for (let k = 0; k < S; k++) {
    g.push(
      trs(
        [
          Math.sin(((k + 0.5) / S) * TAU) * R,
          0,
          Math.cos(((k + 0.5) / S) * TAU) * R,
        ],
        ((k + 0.5) / S) * TAU
      )
    )
    g.set(MAT.PLANK, { ao: 220, snow: 40 })
    for (const o of [-0.13, 0.13])
      g.box([0, 0.45, o], [L + o * 0.8 - 0.03, 0.06, 0.23], 0.012)
    g.set(MAT.PLANK, { ao: 120 })
      .box([-L / 2 + 0.16, 0.2, 0], [0.09, 0.46, 0.4], 0.01)
      .box([L / 2 - 0.16, 0.2, 0], [0.09, 0.46, 0.4], 0.01)
    if (k % 3 !== 1)
      g.set(MAT.SNOW).box(
        [(k % 2 ? -0.1 : 0.12) * L, 0.52, -0.02],
        [L * (k % 2 ? 0.7 : 0.55), 0.13, 0.42],
        0.06
      )
    g.pop()
  }
}

export function addGreatTree(scene) {
  const v = {
    seed: 5,
    H: TREE.height,
    R: 4.0,
    y0: 2.1,
    snow: 0.9,
    slope: 0.04,
    even: true,
    wide: 1.05,
    taper: 1,
    bare: 0.94,
    rise: 0.42,
  }
  const place = (seed = 0) => [{ x: TREE.x, y: TREE.y, z: TREE.z, id: 8, seed }]
  const r = rng(2027)
  const { mesh, list } = spruce(v, 0, {
    gap: 0.35,
    per: 10.5,
    q: {
      twigs: 10,
      barbs: 3,
      rows: 7,
      cols: 4,
      fringe: 4,
      blade: 0.085,
      cover: 0.21,
      pinch: 0.5,
      frost: 0.44,
    },
  })
  scene.add(mesh, place(1), { views: 'mst', label: 'great', foliage: true })
  scene.add(spruce(v, 1).mesh, place(), {
    views: 'r',
    label: 'greatr',
    foliage: true,
  })
  const tips = list
    .map(b => ({
      az: ((b.az % TAU) + TAU) % TAU,
      p: along(b, 0.93),
      end: along(b, 1),
      h: b.h,
      len: b.len,
    }))
    .filter(t => t.h < 0.93)

  const bulbs = garland(r, tips, v, 12.5, 1240)
  const sets = Array.from({ length: BULB_SETS }, () => new Geo())
  bulbs.forEach((p, k) => {
    const g = sets[k % BULB_SETS]
    const q = r.range(0.027, 0.037)
    const k0 = g.p.length / 3
    const aux = (k / (bulbs.length - 1)) * 255
    for (const [x, y, z] of [
      [0, -1.25, 0],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ])
      put(
        g,
        p[0] + x * q,
        p[1] - 0.05 + y * q,
        p[2] + z * q,
        x,
        y,
        z,
        MAT.BULB,
        1,
        0,
        aux
      )
    for (let i = 0; i < 4; i++) {
      const A = k0 + 1 + i
      const B = k0 + 1 + ((i + 1) % 4)
      g.i.push(k0, A, B, k0 + 5, B, A)
    }
  })
  sets.forEach((g, k) =>
    scene.add(g.build(), place(0.07 + k * 0.193), {
      views: 'mr',
      label: 'bulbs',
    })
  )

  const seen = tips.filter(t => Math.sin(t.az) > -0.45)
  const used = []
  const glass = new Geo()
  const decor = new Geo()
  const hang = (n, gap, lo, hi, make) => {
    for (let i = 0, k = 0; i < 4000 && k < n; i++) {
      const t = r.pick(seen)
      const y = t.h
      if (
        y < lo ||
        y > hi ||
        used.some(
          u =>
            Math.hypot(u[0] - t.end[0], u[1] - t.end[1], u[2] - t.end[2]) < gap
        )
      )
        continue
      used.push(t.end)
      make(t, k++)
    }
  }
  decor.set(MAT.STRAW)
  hang(9, 1.1, 0.02, 0.55, t => {
    const R = r.range(0.22, 0.3)
    const p = [t.end[0] * 1.02, t.end[1] - R * 1.7, t.end[2] * 1.02]
    decor.push(trs(p, r() * TAU))
    pavuk(decor, R, 0.016)
    decor.pop()
  })
  hang(34, 0.75, 0.02, 0.86, t => {
    const R = lerp(0.38, 0.2, t.h) * r.range(0.9, 1.12)
    const p = [t.end[0] * 1.03, t.end[1] - R * 0.5, t.end[2] * 1.03]
    decor.push(facing(p, outYaw(p) + r.range(-0.3, 0.3), -0.1, r() * 0.8))
    strawStar(decor, R, 16)
    decor.pop()
  })
  decor.set(MAT.PAINT_RED)
  hang(38, 0.6, 0.02, 0.9, t => {
    const s = lerp(0.3, 0.17, t.h)
    const p = [t.end[0] * 1.02, t.end[1] + 0.02, t.end[2] * 1.02]
    decor.push(facing(p, outYaw(p), -0.15))
    bow(decor, s)
    decor.pop()
  })
  hang(165, 0.3, 0, 0.93, (t, k) => {
    const R = lerp(0.135, 0.085, t.h) * r.range(0.8, 1)
    const n = 4
    const prof = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI
      return [Math.sin(a) * R, -Math.cos(a) * R]
    })
    const p = [t.end[0] * 1.01, t.end[1] - R - 0.07, t.end[2] * 1.01]
    glass
      .push(trs(p))
      .set(MAT.BAUBLE, { aux: [0, 1, 0, 3, 2, 0, 1, 4][k % 8] })
      .lathe(prof, 6)
      .set(MAT.GOLD)
      .cyl([0, R * 0.9, 0], [0, R * 1.25, 0], R * 0.26, R * 0.2, 3, {
        caps: false,
      })
      .pop()
  })
  scene.add(glass.build(), place(0.4), { views: 'm', label: 'baubles' })
  scene.add(decor.build(), place(0.2), { views: 'ms', label: 'straw' })

  const yard = new Geo()
  yard.set(MAT.SNOW)
  yard.patch(
    (w, u) => {
      const a = u * TAU
      const q = w * 6.1
      const x = Math.sin(a) * q
      const z = Math.cos(a) * q
      const n = noise2(x * 2.6 + 50, z * 2.6 + 50)
      return [
        x,
        0.05 +
          (n - 0.5) * 0.09 * smoothstep(6, 4.6, q) +
          0.2 *
            smoothstep(4.3, 5.2, q) *
            smoothstep(6.1, 5.3, q) *
            (0.35 + noise2(x * 0.9 + 9, z * 0.9)) -
          0.12 * smoothstep(5.5, 6.1, q),
        z,
      ]
    },
    18,
    48,
    (w, u) => {
      const q = w * 6.1
      const n = noise2(
        Math.sin(u * TAU) * q * 2.6 + 50,
        Math.cos(u * TAU) * q * 2.6 + 50
      )
      return {
        ao:
          255 *
          lerp(lerp(0.5, 0.95, n), 1, smoothstep(4.2, 5.2, q)) *
          lerp(0.6, 1, smoothstep(0, 2.5, q)),
      }
    }
  )
  bench(yard, 2.5)
  const P = MAT
  ;[
    [-1.9, 3.5, 0.3, 0.72, 0.5, 0.56, P.PAINT_RED, 0, P.GOLD],
    [-1.05, 3.95, -0.25, 0.46, 0.34, 0.46, P.WHITEWASH, 0, P.PAINT_RED],
    [-2.75, 3.0, 0.9, 0.5, 0.62, 0.44, P.PAINT_BLUE, 0, P.GOLD],
    [0.95, 3.75, 0.15, 0.62, 0.42, 0.62, P.PAINT_BLUE, 0, P.WHITEWASH],
    [1.75, 3.45, -0.4, 0.5, 0.7, 0.42, P.PAINT_RED, 0, P.WHITEWASH],
    [2.55, 3.1, 0.5, 0.66, 0.36, 0.44, P.STRAW, 0, P.PAINT_RED],
    [1.5, 4.15, 0.7, 0.34, 0.26, 0.34, P.GOLD, 0, P.PAINT_RED],
    [-1.75, 4.25, 0.1, 0.36, 0.24, 0.3, P.PAINT_BLUE, 0, P.WHITEWASH],
  ].forEach(a => present(yard, ...a))
  scene.add(yard.build(), place(0.6), { views: 'mst', label: 'yard' })
  return {
    top: [TREE.x, TREE.y + TREE.height, TREE.z],
    bulbs: bulbs.length,
    height: TREE.height,
  }
}
