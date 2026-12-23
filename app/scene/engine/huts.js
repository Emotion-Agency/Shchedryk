import { Geo, MAT, smin, smax } from './geo.js'
import { trs, v3, rng, noise2, lerp, clamp, smoothstep } from './math.js'
import { HUTS, WELL, terrainH, lakeD, pathD } from './world.js'

const {
  SNOW,
  LOG,
  PLANK,
  SHINGLE,
  GLASS,
  WHITEWASH,
  BARK,
  STONE,
  PAINT_BLUE,
  PAINT_RED,
  STRAW,
  BAUBLE,
  IRON,
  NEEDLE,
} = MAT

const PI = Math.PI
const UP = [0, 1, 0]
const ICE = { aux: 3 }

class LodGeo extends Geo {
  constructor(fine = true) {
    super()
    this.fine = fine
  }
  box(c, s, bevel, o) {
    return super.box(c, s, this.fine ? bevel : 0, o)
  }
  cyl(a, b, ra, rb, seg = 8, x) {
    return super.cyl(a, b, ra, rb, this.fine ? seg : Math.max(4, seg - 2), x)
  }
  lathe(p, seg, x) {
    return super.lathe(p, this.fine ? seg : Math.min(seg, 6), x)
  }
}

function quadAO(g, p, ao) {
  const n = v3.norm(v3.cross(v3.sub(p[2], p[0]), v3.sub(p[3], p[1])))
  const k = p.map((q, i) => g.vert(q, n, { ao: ao[i] }))[0]
  g.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
}

function pad(
  g,
  a,
  b,
  w,
  h,
  { seed = 1, nv = 5, step = 0.3, round = Math.min(w, 0.3) } = {}
) {
  const d = v3.sub(b, a)
  const L = v3.len(d)
  const t = v3.norm(d)
  const s = v3.norm(v3.cross(UP, t))
  const nu = Math.max(4, Math.ceil(L / (g.fine ? step : step * 1.6)))
  g.set(SNOW).patch(
    (u, v) => {
      const e = (Math.min(u, 1 - u) * L) / round
      const r = e < 1 ? Math.max(0.15, Math.sqrt(1 - (1 - e) ** 2)) : 1
      const n = 0.72 + 0.56 * noise2(u * L * 1.6 + seed * 7.3, seed * 3.7)
      const f = (v * 1.34 - 0.17) * PI
      const x = -Math.cos(f) * w * 0.5 * (0.6 + 0.4 * r) * (0.9 + 0.2 * n)
      const y = Math.sin(f) * h * n * r
      return [
        a[0] + d[0] * u + s[0] * x,
        a[1] + d[1] * u + y + s[1] * x,
        a[2] + d[2] * u + s[2] * x,
      ]
    },
    nu,
    g.fine ? nv : Math.min(nv, 4)
  )
}

const revolve = (g, c, fn, nu, nv, o) =>
  g.patch(
    (u, v) => {
      const a = u * PI * 2
      const [r, y] = fn(a, v)
      return [c[0] + Math.cos(a) * r, c[1] + y, c[2] - Math.sin(a) * r]
    },
    nu,
    nv,
    o
  )

function dome(g, c, r, h, { seed = 1, nu = 10, nv = 4, sq = 0 } = {}) {
  const box = a =>
    lerp(1, 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), sq)
  revolve(
    g.set(SNOW),
    c,
    (a, v) => {
      const f = v * (PI / 2 + 0.38) - 0.39
      const n =
        0.88 +
        0.24 * noise2(Math.cos(a) * 1.3 + seed * 5.1, Math.sin(a) * 1.3 + seed)
      return [
        Math.cos(f) * r * n * box(a),
        (Math.sin(f) + 0.2) * h * (0.7 + 0.3 * n),
      ]
    },
    g.fine ? nu : Math.min(nu, 7),
    g.fine ? nv : 3
  )
}

const icicle = (g, p, l, r) =>
  g
    .set(BAUBLE, ICE)
    .cyl(p, [p[0], p[1] - l, p[2]], r, 0.004, 5, { caps: false })

const stone = (g, c, s, r) =>
  g
    .push(
      trs(c, r.range(-0.25, 0.25), 1, r.range(-0.1, 0.1), r.range(-0.1, 0.1))
    )
    .box([0, 0, 0], s, Math.min(...s) * 0.3)
    .pop()

function log(
  g,
  a,
  b,
  r,
  n,
  { ao = 1, cut = [0, 0], snow = 0, seg = g.fine ? 8 : 6 } = {}
) {
  const t = v3.norm(v3.sub(b, a))
  const up = v3.norm(v3.cross(t, n))
  const s = up[1] < 0 ? -1 : 1
  const k = g.count
  const r2 = r * 0.94
  for (let i = 0; i <= seg; i++) {
    const f = (i / seg) * PI * 2
    const c = Math.cos(f)
    const q = Math.sin(f) * s
    const d = v3.add(v3.mul(n, c), v3.mul(up, q))
    const o = {
      ao: 255 * ao * lerp(0.16, 1, smoothstep(-0.1, 0.95, c)),
      snow: q > 0.5 ? snow : 0,
    }
    g.vert(v3.mad(a, d, r), d, o)
    g.vert(v3.mad(b, d, r2), d, o)
    if (i < seg) {
      const j = k + i * 2
      g.i.push(j, j + 2, j + 3, j, j + 3, j + 1)
    }
  }
  for (const [e, p, q, m] of [
    [0, a, r, -1],
    [1, b, r2, 1],
  ])
    if (cut[e]) {
      const N = v3.mul(t, m)
      const j = g.vert(p, N, { ao: 230 * ao })
      for (let i = 0; i <= seg; i++) {
        const f = (i / seg) * PI * 2
        g.vert(
          v3.add(
            p,
            v3.add(v3.mul(n, Math.cos(f) * q), v3.mul(up, Math.sin(f) * q * s))
          ),
          N,
          { ao: 175 * ao }
        )
        if (i < seg) g.i.push(j, j + 1 + i, j + 2 + i)
      }
    }
}

function logWall(
  g,
  p0,
  dir,
  len,
  n,
  { y0, rows, r, odd, ext, holes = [], rand }
) {
  const h = r * 1.93
  const top = y0 + rows * h
  for (let i = 0; i < rows; i++) {
    const y = y0 + (i + (odd ? 1 : 0.5)) * h
    const R = r * rand.range(0.96, 1.05)
    const e = ext + rand.range(-0.06, 0.08)
    const at = x => [p0[0] + dir[0] * x, y, p0[2] + dir[2] * x]
    let spans = [[-e, len + e]]
    for (const [a, b, lo, hi] of holes)
      if (y + r * 0.6 > lo && y - r * 0.6 < hi)
        spans = spans.flatMap(([s, t]) =>
          a > s && b < t
            ? [
                [s, a],
                [b, t],
              ]
            : [[s, t]]
        )
    for (const [s, t] of spans)
      log(g.set(LOG), at(s), at(t), R, n, {
        ao: lerp(1, 0.5, smoothstep(top - 1.1, top, y)),
        cut: [s < 0, t > len],
        snow: s < 0 || t > len ? 40 : 0,
      })
  }
}

function carvedPost(g, x, z, y0, y1, r, mat = PLANK) {
  const H = y1 - y0
  const p = [
    [1, 0],
    [1, 0.16],
    [0.62, 0.2],
    [0.9, 0.27],
    [0.95, 0.33],
    [0.6, 0.4],
    [0.52, 0.55],
    [0.6, 0.68],
    [0.98, 0.74],
    [0.6, 0.79],
    [1, 0.84],
    [1, 1],
  ]
  g.push(trs([x, y0, z]))
    .set(mat, { ao: 225 })
    .lathe(
      p.map(([a, b]) => [a * r, b * H]),
      8,
      { phase: PI / 8 }
    )
    .pop()
}

const beam = (g, a, b, w, h = w) => {
  const d = v3.sub(b, a)
  const L = v3.len(d)
  g.push(
    trs(v3.lerp(a, b, 0.5), Math.atan2(d[0], d[2]), 1, -Math.asin(d[1] / L))
  )
    .box([0, 0, 0], [w, h, L], Math.min(w, h) * 0.15)
    .pop()
}

function windowAt(g, pos, yaw, w, h, id, style, seed) {
  g.push(trs(pos, yaw))
  const c = 0.13
  const paint = style === 'blue' ? PAINT_BLUE : PLANK
  const out = 0.1
  g.set(GLASS, { aux: id * 20 }).quad(
    [-w / 2, 0, 0.015],
    [w / 2, 0, 0.015],
    [w / 2, h, 0.015],
    [-w / 2, h, 0.015]
  )
  if (style === 'white')
    g.set(WHITEWASH, { ao: 215 })
      .box([0, h / 2 + 0.02, 0.01], [w + 0.78, h + 0.66, 0.06], 0.02)
      .set(GLASS, { aux: id * 20 })
      .quad(
        [-w / 2, 0, 0.045],
        [w / 2, 0, 0.045],
        [w / 2, h, 0.045],
        [-w / 2, h, 0.045]
      )
  g.set(paint, { ao: 235 })
  for (const s of [-1, 1])
    g.box(
      [s * (w / 2 + c / 2), h / 2, out / 2 + 0.01],
      [c, h + c * 2, out],
      0.018
    )
  g.box(
    [0, h + c / 2, out / 2 + 0.02],
    [w + c * 2.7, c, out + 0.02],
    0.018
  ).box([0, -c / 2, out / 2 + 0.04], [w + c * 3.2, c * 0.8, out + 0.12], 0.02)
  g.set(style === 'blue' ? WHITEWASH : paint, { ao: 200 })
    .box([0, h / 2, 0.05], [0.05, h, 0.045])
    .box([0, h * 0.62, 0.05], [w, 0.05, 0.05])
  if (style === 'carved') {
    const y = h + c
    const a = w / 2 + 0.2
    g.set(PLANK, { ao: 225 })
    g.tri([-a, y, 0.08], [a, y, 0.08], [0, y + 0.3, 0.08])
    beam(g, [-a - 0.05, y - 0.01, 0.09], [0.02, y + 0.33, 0.09], 0.14, 0.055)
    beam(g, [a + 0.05, y - 0.01, 0.09], [-0.02, y + 0.33, 0.09], 0.14, 0.055)
    pad(g, [-a - 0.05, y + 0.03, 0.09], [-0.02, y + 0.37, 0.09], 0.16, 0.09, {
      seed,
      nv: 4,
    })
    pad(g, [a + 0.05, y + 0.03, 0.09], [0.02, y + 0.37, 0.09], 0.16, 0.09, {
      seed: seed + 3,
      nv: 4,
    })
    g.set(PAINT_RED).box([0, y + 0.13, 0.095], [0.11, 0.11, 0.02])
  }
  if (style === 'blue')
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + c + 0.27)
      const y = h / 2
      g.set(PAINT_BLUE, { ao: 230 }).box(
        [x, y, 0.045],
        [0.46, h + 0.12, 0.05],
        0.012
      )
      g.set(WHITEWASH, { ao: 235 })
        .box([x, y + h * 0.27, 0.075], [0.3, h * 0.34, 0.015])
        .box([x, y - h * 0.27, 0.075], [0.3, h * 0.34, 0.015])
      g.set(PAINT_BLUE)
        .box([x, y + h * 0.27, 0.084], [0.2, h * 0.24, 0.015])
        .box([x, y - h * 0.27, 0.084], [0.2, h * 0.24, 0.015])
      g.push(trs([x, y, 0.08], 0, 1, 0, PI / 4))
        .set(PAINT_RED)
        .box([0, 0, 0], [0.11, 0.11, 0.03])
        .pop()
    }
  pad(
    g,
    [-w / 2 - 0.16, -0.015, 0.13],
    [w / 2 + 0.16, -0.015, 0.13],
    0.2,
    0.13,
    { seed: seed + 1, step: 0.16 }
  )
  if (style !== 'carved')
    pad(
      g,
      [-w / 2 - 0.14, h + c, 0.08],
      [w / 2 + 0.14, h + c, 0.08],
      0.13,
      0.07,
      { seed: seed + 2, nv: 4 }
    )
  g.pop()
}

function doorAt(g, pos, w, h, paint) {
  g.push(trs(pos))
  const n = 5
  const b = w / n
  g.set(LOG, { ao: 40 }).box([0, h / 2, -0.03], [w, h, 0.02])
  for (let i = 0; i < n; i++)
    g.set(paint, { ao: 215 }).box(
      [-w / 2 + b * (i + 0.5), h / 2, 0.02],
      [b - 0.018, h, 0.05],
      0.012
    )
  g.set(PLANK, { ao: 230 })
  for (const s of [-1, 1])
    g.box([s * (w / 2 + 0.08), h / 2 + 0.05, 0.06], [0.16, h + 0.1, 0.16], 0.02)
  g.box([0, h + 0.1, 0.08], [w + 0.5, 0.18, 0.2], 0.02)
  g.set(IRON)
  for (const y of [0.35, h - 0.35])
    g.box([-w * 0.12, y, 0.052], [w * 0.7, 0.05, 0.015])
  g.box([w * 0.36, h * 0.48, 0.07], [0.04, 0.16, 0.05])
  g.push(trs([0, h * 0.7, 0.09]))
  const N = g.fine ? 11 : 7
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2
    const c = Math.cos(a) * 0.21
    const s = Math.sin(a) * 0.21
    const d = 0.13
    g.set(NEEDLE, { ao: 210, snow: s > 0.05 ? 110 : 0 }).cyl(
      [c, s, 0],
      [c - ((s * d) / 0.21) * 1.1, s + ((c * d) / 0.21) * 1.1, 0.03],
      0.075,
      0.03,
      5
    )
  }
  g.set(PAINT_RED)
    .box([0, -0.23, 0.07], [0.17, 0.08, 0.04], 0.015)
    .box([-0.05, -0.33, 0.06], [0.04, 0.17, 0.015])
    .box([0.05, -0.33, 0.06], [0.04, 0.17, 0.015])
  g.pop().pop()
}

function lantern(g, x, y, z) {
  g.set(IRON)
    .box([x, y + 0.21, z], [0.17, 0.03, 0.17])
    .box([x, y - 0.12, z], [0.17, 0.03, 0.17])
    .cyl([x, y + 0.22, z], [x, y + 0.42, z], 0.012, 0.012, 4, { caps: false })
    .cyl([x, y + 0.22, z], [x, y + 0.3, z], 0.1, 0.02, 6)
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    g.box([x + i * 0.07, y + 0.045, z + j * 0.07], [0.016, 0.32, 0.016])
  g.set(GLASS, { aux: 240 }).box([x, y + 0.03, z], [0.115, 0.24, 0.115])
}

function makeRoof({ ex, ez, eave, lo, hi, s0, kx, sag, seed, melt, cover }) {
  const w = 0.28
  const f = s => lo * s + (hi - lo) * w * Math.log1p(Math.exp((s - s0) / w))
  const df = s => lo + (hi - lo) / (1 + Math.exp((s0 - s) / w))
  const xr = ex - ez / kx
  const y = (x, z, s) =>
    eave +
    f(smin(s, ez - 0.12, 0.6)) -
    sag * Math.max(0, 1 - (x / (xr + 1.2)) ** 2) * clamp(s / ez) ** 2 +
    (noise2(x * 0.6 + seed, z * 0.6 + 9) - 0.5) * 0.13
  const soft = (v, k) => Math.sqrt(v * v + k * k)
  const inset = (x, z) =>
    smin((ex + 0.06 - soft(x, 0.1)) * kx, ez + 0.06 - soft(z, 0.4), 1.15)
  const sdf = (x, Y, z) => {
    const s = inset(x, z)
    const sl = df(s)
    const c = 1 / Math.sqrt(1 + sl * sl)
    const base = y(x, z, Math.max(s, -0.4))
    const rough = (Y - base) * c
    if (rough > 1.1 || rough < -0.9)
      return rough > 0 ? rough - 0.55 : -rough - 0.2
    const n = noise2(x * 0.55 + seed * 3, z * 0.55 + seed)
    const n2 = noise2(x * 1.7 + seed, z * 1.7 - seed)
    const ridge =
      smoothstep(ez - 1.1, ez - 0.4, s) * noise2(x * 0.9 + seed, 4.7)
    const t = lerp(
      cover * (0.62 + 0.72 * n + 0.16 * n2 + 0.5 * ridge) +
        0.1 * smoothstep(0.9, 0.1, s),
      0.03,
      smoothstep(0.85, 0.35, Math.hypot(x - melt[0], z - melt[1]))
    )
    const lip = 0.12 + 0.2 * noise2(x * 0.8 + 5 * seed, z * 0.8) + 0.07 * n2
    return smax(
      smax(rough - t, -s - lip, 0.42),
      -rough - 0.1 - 0.16 * smoothstep(0.1, -0.2, s),
      0.14
    )
  }
  const at = (k, u, s) => {
    const X = ex - s / kx
    const Z = ez - s
    const q = u * 2 - 1
    return k === 0
      ? [X * q, Z]
      : k === 1
        ? [X, -Z * q]
        : k === 2
          ? [-X * q, -Z]
          : [-X, Z * q]
  }
  const P = (k, u, s, dy = 0) => {
    const [x, z] = at(k, u, s)
    return [x, y(x, z, s) + dy, z]
  }
  return {
    ex,
    ez,
    y,
    at,
    P,
    sdf,
    kx,
    xr,
    hollow: (x, z) => Math.exp(-(((inset(x, z) - s0) / 0.55) ** 2)),
    top: x => y(x, 0, ez),
    height: (x, z) =>
      y(x, z, Math.min((ex - Math.abs(x)) * kx, ez - Math.abs(z))),
  }
}

function roofShell(g, R, mat, { thick, over, rafters = true }) {
  const fall = mat === STRAW ? 0.1 : 0.03
  for (let k = 0; k < 4; k++) {
    const nu = k % 2 ? 6 : 10
    const nv = 7
    g.set(mat, { snow: 70 }).patch(
      (u, v) => R.P(k, u, v * (R.ez - 0.015)),
      nu,
      nv,
      (u, v) => ({ snow: 60 + 90 * noise2(u * 9 + k * 5, v * 6), ao: 255 })
    )
    const prof = [
      [0, 0, 210],
      [fall * 0.4, -thick * 0.55, 190],
      [fall * 2, -thick, 130],
      [over + 0.1, -thick - 0.02, 70],
    ]
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < 3; j++) {
        const q = (d, e) => {
          const [s, dy] = prof[j + d]
          return R.P(k, (i + e) / nu, s, dy)
        }
        g.set(j === 2 ? PLANK : mat)
        quadAO(
          g,
          [q(0, 0), q(1, 0), q(1, 1), q(0, 1)],
          [prof[j][2], prof[j + 1][2], prof[j + 1][2], prof[j][2]]
        )
      }
    if (rafters && g.fine) {
      const L = (k % 2 ? R.ez : R.ex) * 2
      const n = Math.round(L / 0.85)
      g.set(LOG, { ao: 150 })
      for (let i = 1; i < n; i++) {
        const u = i / n
        const a = R.P(k, u, 0.12, -thick - 0.07)
        const s = over + 0.05
        const e = R.at(k, u, 0.12)
        const [x, z] =
          k % 2
            ? [Math.sign(e[0]) * (R.ex - s / R.kx), e[1]]
            : [e[0], Math.sign(e[1]) * (R.ez - s)]
        beam(g, a, [x, R.y(x, z, s) - thick - 0.08, z], 0.1, 0.13)
      }
    }
  }
}

function roofSnow(g, R, { extra, zMax = 0 } = {}) {
  const cell = g.fine ? 0.25 : 0.36
  const k = g.i.length
  const d = extra
    ? (x, y, z) => smin(R.sdf(x, y, z), extra(x, y, z), 0.5)
    : R.sdf
  const yTop = Math.max(R.top(0), R.top(R.xr)) + 0.75
  const e = 0.62
  g.set(SNOW).nets(
    d,
    [-R.ex - e, R.y(0, R.ez, 0) - 0.55, -R.ez - e],
    [R.ex + e, yTop, Math.max(R.ez + e, zMax)],
    cell,
    (p, n) => ({ ao: n[1] < -0.1 ? 120 : 255 - 55 * R.hollow(p[0], p[2]) })
  )
  const buried = q => {
    const x = g.p[q * 3]
    const y = g.p[q * 3 + 1]
    const z = g.p[q * 3 + 2]
    return (
      Math.min(R.ex - Math.abs(x), R.ez - Math.abs(z)) > 0.12 &&
      y < R.height(x, z) - 0.02
    )
  }
  let w = k
  for (let j = k; j < g.i.length; j += 3) {
    const a = g.i[j]
    const b = g.i[j + 1]
    const c = g.i[j + 2]
    if (buried(a) && buried(b) && buried(c)) continue
    g.i[w++] = a
    g.i[w++] = b
    g.i[w++] = c
  }
  g.i.length = w
}

function icicles(g, R, thick, rand, n) {
  if (g.fine)
    for (let c = 0; c < n; c++) {
      const k = rand.pick([0, 0, 0, 1, 3])
      const u0 = rand.range(0.14, 0.78)
      const m = rand.int(3, 6)
      for (let i = 0; i < m; i++) {
        const p = R.P(
          k,
          clamp(u0 + i * 0.016 * rand.range(0.7, 1.3)),
          0.02,
          -thick * 0.4
        )
        icicle(g, p, rand.range(0.16, 0.5), rand.range(0.018, 0.034))
      }
    }
}

function chimney(g, x, z, y0, y1, w, seed) {
  g.set(WHITEWASH, { ao: 235 })
    .box([x, (y0 + y1) / 2, z], [w, y1 - y0, w], 0.04)
    .box([x, y1 - 0.02, z], [w + 0.16, 0.12, w + 0.16], 0.03)
    .set(IRON, { ao: 40 })
    .box([x, y1 + 0.05, z], [w * 0.7, 0.04, w * 0.7])
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      g.set(WHITEWASH, { ao: 190 }).box(
        [x + i * w * 0.38, y1 + 0.13, z + j * w * 0.38],
        [0.14, 0.24, 0.14]
      )
  g.set(STONE).box([x, y1 + 0.28, z], [w + 0.22, 0.08, w + 0.22], 0.02)
  dome(g, [x, y1 + 0.31, z], w * 0.62, 0.27, { seed, sq: 0.45, nu: 14 })
  return [x, y1 + 0.5, z]
}

function drift(g, hx, hz, h, seed, gap) {
  const R0 = 0.3
  const sx = 2 * (hx - R0)
  const sz = 2 * (hz - R0)
  const sides = [
    [sx, [1, 1], [-1, 0], PI / 2],
    [sz, [-1, 1], [0, -1], PI],
    [sx, [-1, -1], [1, 0], PI * 1.5],
    [sz, [1, -1], [0, 1], PI * 2],
  ]
  const arc = 1.2
  const T = 2 * (sx + sz) + 4 * arc
  g.set(SNOW).patch(
    (u, v) => {
      let l = clamp(u, 0, 0.99999) * T
      let x = 0
      let z = 0
      let dx = 0
      let dz = 0
      for (const [L, c, d, a0] of sides) {
        if (l < L) {
          x = c[0] * (hx - R0) + d[0] * l
          z = c[1] * (hz - R0) + d[1] * l
          dx = d[0] === 0 ? c[0] : 0
          dz = d[0] === 0 ? 0 : c[1]
          break
        }
        l -= L
        if (l < arc) {
          const a = a0 + ((l / arc) * PI) / 2
          x = (c[0] + 2 * d[0]) * (hx - R0)
          z = (c[1] + 2 * d[1]) * (hz - R0)
          dx = Math.cos(a)
          dz = Math.sin(a)
          break
        }
        l -= arc
      }
      const n = noise2(x * 0.45 + seed, z * 0.45)
      const reach = 1.5 + 1.1 * noise2(x * 0.3, z * 0.3 + seed * 2)
      const door = gap
        ? smoothstep(1.5, 0.2, z < 0 ? 9 : Math.max(gap[0] - x, x - gap[1], 0))
        : 0
      const d = R0 - 0.12 + v * reach
      const q = 1 - v
      const H = h * (0.7 + 0.5 * n) * (1 - 0.85 * door)
      return [
        x + dx * d,
        H * q * q * (1.35 - 0.35 * q) + 0.05 * q - 0.13 * v * v,
        z + dz * d,
      ]
    },
    g.fine ? 60 : 40,
    g.fine ? 7 : 5,
    (u, v) => ({ ao: 255 * lerp(0.62, 1, smoothstep(0, 0.4, v)) })
  )
}

function foundation(g, hx, hz, h, rand) {
  g.set(STONE, { ao: 190 })
  if (g.fine)
    for (const s of [-1, 1]) {
      for (let x = -hx; x < hx;) {
        const w = rand.range(0.35, 0.75)
        if (s > 0 || Math.abs(x) > hx - 1)
          stone(
            g,
            [Math.min(x + w / 2, hx), h * 0.42, s * hz],
            [w * 0.97, h * rand.range(0.95, 1.2), 0.34],
            rand
          )
        x += w
      }
      for (let z = -hz; z < hz;) {
        const w = rand.range(0.35, 0.75)
        stone(
          g,
          [s * hx, h * 0.42, Math.min(z + w / 2, hz)],
          [0.34, h * rand.range(0.95, 1.2), w * 0.97],
          rand
        )
        z += w
      }
    }
  g.box([0, h * 0.4, 0], [hx * 2, h, hz * 2])
}

function strings(g, x, y, z, n, rand) {
  for (let i = 0; i < n; i++) {
    const X = x + i * 0.17
    const L = rand.int(4, 6)
    const corn = i % 3 === 1
    g.set(corn ? STRAW : PAINT_RED, { ao: 215 })
    for (let j = 0; j < L; j++)
      g.cyl(
        [X, y - j * 0.12, z],
        [X + rand.range(-0.05, 0.05), y - 0.15 - j * 0.12, z + 0.03],
        0.045,
        0.012,
        5
      )
  }
}

function hutsul(fine) {
  const g = new LodGeo(fine)
  const rand = rng(11)
  const W = 4.25
  const D = 2.95
  const r = 0.142
  const y0 = 0.42
  const rows = 9
  const Y = 0.95 + 0.42
  const wh = 1.02
  const R = makeRoof({
    ex: W + 1.05,
    ez: D + 1.05,
    eave: 2.52,
    lo: 0.42,
    hi: 1.38,
    s0: 1.15,
    kx: 1.3,
    sag: 0.28,
    seed: 3,
    cover: 0.36,
    melt: [1.45, -0.55],
  })
  foundation(g, W + 0.04, D + 0.04, y0, rand)
  const win = x => [x + W - 0.5, x + W + 0.5, Y, Y + wh]
  logWall(g, [-W, 0, D], [1, 0, 0], W * 2, [0, 0, 1], {
    y0,
    rows,
    r,
    odd: 0,
    ext: 0.36,
    rand,
    holes: [win(-2.65), win(2.65), [W - 0.62, W + 0.62, 0, 2.45]],
  })
  logWall(g, [-W, 0, -D], [1, 0, 0], W * 2, [0, 0, -1], {
    y0,
    rows,
    r,
    odd: 0,
    ext: 0.36,
    rand,
  })
  for (const s of [-1, 1])
    logWall(g, [s * W, 0, -D], [0, 0, 1], D * 2, [s, 0, 0], {
      y0,
      rows,
      r,
      odd: 1,
      ext: 0.36,
      rand,
      holes: [[D + 0.2 - 0.5, D + 0.2 + 0.5, Y, Y + wh]],
    })
  windowAt(g, [-2.65, Y, D + 0.06], 0, 1, wh, 1, 'carved', 2)
  windowAt(g, [2.65, Y, D + 0.06], 0, 1, wh, 2, 'carved', 5)
  windowAt(g, [W + 0.06, Y, 0.2], PI / 2, 1, wh, 3, 'carved', 8)
  windowAt(g, [-W - 0.06, Y, 0.2], -PI / 2, 1, wh, 4, 'carved', 11)
  doorAt(g, [0, y0, D + 0.05], 1.05, 1.92, PLANK)
  roofShell(g, R, SHINGLE, { thick: 0.13, over: 1.05 })
  const zp = D + 1.75
  const wp = 1.35
  const yp = 2.55
  const gab = 1.0
  g.set(PLANK, { ao: 200 })
  for (let i = 0; i < 7; i++)
    g.box(
      [0, y0 - 0.06, D + 0.25 + i * 0.25],
      [wp * 2 + 0.2, 0.08, 0.235],
      0.012
    )
  g.set(STONE, { ao: 200 }).box(
    [0, y0 * 0.4, D + 0.95],
    [wp * 2, y0 * 0.8, 1.6]
  )
  stone(g, [0, 0.12, zp + 0.33], [1.5, 0.26, 0.4], rand)
  pad(g, [-0.72, 0.24, zp + 0.36], [-0.3, 0.24, zp + 0.36], 0.36, 0.09, {
    seed: 4,
  })
  for (const s of [-1, 1]) {
    carvedPost(g, s * wp, zp, y0, yp, 0.115)
    carvedPost(g, s * wp, D + 0.3, y0, yp, 0.1)
    g.set(LOG, { ao: 200 })
    beam(g, [s * wp, yp, D], [s * wp, yp, zp + 0.3], 0.17)
    g.set(PLANK, { ao: 220 })
    beam(g, [s * wp, yp - 0.42, zp], [s * (wp - 0.4), yp - 0.02, zp], 0.09)
    g.box([s * wp, y0 + 0.78, D + 1], [0.09, 0.09, 1.4], 0.015).box(
      [s * wp, y0 + 0.12, D + 1],
      [0.07, 0.07, 1.4]
    )
    for (let i = 0; i < 5; i++)
      g.box([s * wp, y0 + 0.45, D + 0.52 + i * 0.25], [0.035, 0.62, 0.15])
    pad(
      g,
      [s * wp, y0 + 0.82, D + 0.45],
      [s * wp, y0 + 0.82, zp - 0.1],
      0.14,
      0.12,
      { seed: 6 + s }
    )
    const e = wp + 0.42
    const q = (x, z) => [s * x, yp + 0.1 + ((wp - x) / wp) * gab, z]
    g.set(SHINGLE, { ao: 230, snow: 90 })
    quadAO(
      g,
      s > 0
        ? [q(0, zp + 0.42), q(e, zp + 0.42), q(e, D - 0.4), q(0, D - 1.2)]
        : [q(e, zp + 0.42), q(0, zp + 0.42), q(0, D - 1.2), q(e, D - 0.4)],
      [230, 230, 230, 230]
    )
    g.set(PLANK, { ao: 235 })
    beam(
      g,
      [s * (e + 0.03), q(e, 0)[1] - 0.07, zp + 0.43],
      [-s * 0.04, yp + gab + 0.08, zp + 0.43],
      0.05,
      0.2
    )
  }
  g.set(LOG, { ao: 215 })
  beam(g, [-wp - 0.25, yp + 0.02, zp], [wp + 0.25, yp + 0.02, zp], 0.17)
  g.set(PLANK, { ao: 170 }).tri(
    [-wp, yp + 0.1, zp + 0.05],
    [wp, yp + 0.1, zp + 0.05],
    [0, yp + gab + 0.08, zp + 0.05]
  )
  g.set(PAINT_BLUE)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2
    g.push(
      trs(
        [Math.cos(a) * 0.15, yp + 0.42 + Math.sin(a) * 0.15, zp + 0.07],
        0,
        1,
        0,
        a
      )
    )
      .box([0, 0, 0], [0.17, 0.05, 0.03])
      .pop()
  }
  g.set(PAINT_RED).cyl(
    [0, yp + 0.42, zp + 0.06],
    [0, yp + 0.42, zp + 0.11],
    0.07,
    0.06,
    8
  )
  lantern(g, 0, yp - 0.52, zp)
  const slab = (x, y, z) => {
    const X = Math.sqrt(x * x + 0.03)
    const c = 0.8
    const s = (y - (yp + 0.1 + ((wp - X) / wp) * gab)) * c
    const n = noise2(x * 1.3 + 4, z * 1.3)
    return smax(
      smax(
        smax(s - 0.24 - 0.1 * n, X - wp - 0.46 - 0.1 * n, 0.24),
        smax(z - zp - 0.5 - 0.09 * n, D - 1.4 - z, 0.1),
        0.24
      ),
      -s - 0.03,
      0.1
    )
  }
  roofSnow(g, R, { extra: slab, zMax: zp + 0.95 })
  for (const s of [-1, 1]) {
    g.set(LOG)
    const x = s * (R.xr - 0.05)
    const y = R.top(x)
    g.push(trs([x, y, 0]))
      .lathe(
        [
          [0.07, 0],
          [0.07, 0.55],
          [0.15, 0.68],
          [0.05, 0.8],
          [0.11, 0.92],
          [0.0, 1.3],
        ],
        7
      )
      .pop()
  }
  icicles(g, R, 0.13, rand, 9)
  drift(g, W + 0.3, D + 0.3, 0.5, 3, [-1.5, 1.5])
  return {
    g,
    R,
    chimney: chimney(g, 1.45, -0.55, 5, R.top(1.45) + 0.75, 0.66, 2),
    lamp: [2.3, 1.6, D + 1.85],
    wall: [W, D],
  }
}

function boyko(fine) {
  const g = new LodGeo(fine)
  const rand = rng(23)
  const W = 4.6
  const D0 = -2.95
  const D1 = 1.85
  const r = 0.135
  const y0 = 0.36
  const rows = 9
  const Y = 0.93 + 0.36
  const wh = 0.92
  const zg = 3.0
  const R = makeRoof({
    ex: W + 0.8,
    ez: 3.65,
    eave: 2.62,
    lo: 0.75,
    hi: 1.75,
    s0: 0.95,
    kx: 1.55,
    sag: 0.42,
    seed: 8,
    cover: 0.34,
    melt: [-1.6, -0.7],
  })
  foundation(g, W + 0.05, 3.08, y0, rand)
  const win = x => [x + W - 0.42, x + W + 0.42, Y, Y + wh]
  logWall(g, [-W, 0, D1], [1, 0, 0], W * 2, [0, 0, 1], {
    y0,
    rows,
    r,
    odd: 0,
    ext: 0.32,
    rand,
    holes: [win(-3.2), win(-1.35), win(3.0), [W + 0.72, W + 1.68, 0, 2.3]],
  })
  logWall(g, [-W, 0, D0], [1, 0, 0], W * 2, [0, 0, -1], {
    y0,
    rows,
    r,
    odd: 0,
    ext: 0.32,
    rand,
  })
  for (const s of [-1, 1]) {
    logWall(g, [s * W, 0, D0], [0, 0, 1], D1 - D0, [s, 0, 0], {
      y0,
      rows,
      r,
      odd: 1,
      ext: 0.32,
      rand,
      holes: [[2.4 - 0.42, 2.4 + 0.42, Y, Y + wh]],
    })
    windowAt(
      g,
      [s * (W + 0.1), Y, D0 + 2.4],
      (s * PI) / 2,
      0.84,
      wh,
      s > 0 ? 4 : 5,
      'white',
      9 + s
    )
  }
  windowAt(g, [-3.2, Y, D1 + 0.1], 0, 0.84, wh, 1, 'white', 2)
  windowAt(g, [-1.35, Y, D1 + 0.1], 0, 0.84, wh, 2, 'white', 4)
  windowAt(g, [3.0, Y, D1 + 0.1], 0, 0.84, wh, 3, 'white', 6)
  doorAt(g, [1.2, y0, D1 + 0.06], 0.96, 1.85, PLANK)
  roofShell(g, R, STRAW, { thick: 0.32, over: 0.62, rafters: false })
  g.set(PLANK, { ao: 170 })
  for (let i = 0; i < 5; i++)
    g.box(
      [0, y0 - 0.05, D1 + 0.26 + i * 0.25],
      [W * 2 + 0.3, 0.09, 0.235],
      0.012
    )
  const posts = [-4.5, -2.35, -0.05, 2.15, 4.5]
  const yb = 2.58
  for (const x of posts) {
    carvedPost(g, x, zg, y0, yb, 0.115)
    g.set(PLANK, { ao: 200 })
    for (const s of [-1, 1])
      if (Math.abs(x + s * 0.5) < 4.6)
        beam(g, [x, yb - 0.5, zg], [x + s * 0.46, yb - 0.02, zg], 0.09)
  }
  g.set(LOG, { ao: 180 })
  beam(g, [-W - 0.35, yb + 0.06, zg], [W + 0.35, yb + 0.06, zg], 0.19)
  for (const s of [-1, 1])
    beam(g, [s * W, yb + 0.06, D1], [s * W, yb + 0.06, zg + 0.3], 0.17)
  for (let k = 0; k < 4; k++)
    if (k !== 2) {
      const a = posts[k] + 0.1
      const b = posts[k + 1] - 0.1
      const n = Math.round((b - a) / 0.2)
      g.set(PLANK, { ao: 225 })
        .box([(a + b) / 2, y0 + 0.74, zg], [b - a, 0.08, 0.12], 0.015)
        .box([(a + b) / 2, y0 + 0.14, zg], [b - a, 0.07, 0.08])
      for (let i = 0; i < n; i++) {
        const x = a + ((i + 0.5) * (b - a)) / n
        g.box([x, y0 + 0.44, zg], [0.145, 0.54, 0.03])
      }
      pad(g, [a, y0 + 0.78, zg], [b, y0 + 0.78, zg], 0.17, 0.14, {
        seed: k + 2,
      })
    }
  g.set(STONE, { ao: 200 })
  stone(g, [1.1, 0.1, zg + 0.38], [1.5, 0.24, 0.42], rand)
  strings(g, -0.2, 2.45, D1 + 0.24, 5, rand)
  lantern(g, 2.15, yb - 0.62, zg + 0.2)
  roofSnow(g, R)
  g.set(BARK)
  for (let x = -R.xr + 0.2; x <= R.xr; x += 0.95) {
    const y = R.top(x) + 0.1
    const t = rand.range(-0.06, 0.06)
    for (const s of [-1, 1])
      g.cyl(
        [x + t, y - 0.75, s * 0.62],
        [x - t, y + 0.72, -s * 0.36],
        0.045,
        0.034,
        5
      )
  }
  icicles(g, R, 0.32, rand, 8)
  drift(g, W + 0.25, 3.2, 0.5, 14, [0.3, 1.9])
  return {
    g,
    R,
    chimney: chimney(g, -1.6, -0.7, 5, R.top(-1.6) + 0.55, 0.62, 5),
    lamp: [-1.2, 1.6, D1 + 2.0],
    wall: [W, 3.0],
  }
}

function lime(fine) {
  const g = new LodGeo(fine)
  const rand = rng(37)
  const W = 4.1
  const D = 2.8
  const y0 = 0.28
  const H = 2.75
  const Y = 0.98 + 0.28
  const wh = 0.98
  const R = makeRoof({
    ex: W + 0.8,
    ez: D + 0.8,
    eave: 2.55,
    lo: 0.62,
    hi: 1.22,
    s0: 0.9,
    kx: 1.2,
    sag: 0.32,
    seed: 15,
    cover: 0.38,
    melt: [-1.3, -0.5],
  })
  foundation(g, W + 0.05, D + 0.05, y0, rand)
  const side = [
    [[-W, D], [1, 0], W * 2],
    [[W, D], [0, -1], D * 2],
    [[W, -D], [-1, 0], W * 2],
    [[-W, -D], [0, 1], D * 2],
  ]
  for (const [o, d, L] of side)
    for (const [m, a, b, k] of [
      [WHITEWASH, y0, H + 0.25, 0],
      [PAINT_BLUE, y0 - 0.05, y0 + 0.42, 0.035],
      [PAINT_BLUE, H - 0.42, H - 0.36, 0.02],
    ])
      g.set(m).patch(
        (u, v) => {
          const l = lerp(-k, L + k, u)
          const y = lerp(a, b, v)
          const x = o[0] + d[0] * l
          const z = o[1] + d[1] * l
          const n = k + (noise2(l * 0.8 + o[0], y * 0.9) - 0.5) * 0.07
          return [x - d[1] * n, y, z + d[0] * n]
        },
        k ? 8 : 14,
        k ? 1 : 6,
        (u, v) => ({
          ao:
            255 *
            (k > 0.03
              ? 0.9
              : lerp(1, 0.42, smoothstep(H - 1, H, lerp(a, b, v)))),
        })
      )
  for (const [x, i] of [
    [-2.75, 1],
    [-0.75, 2],
    [2.75, 3],
  ])
    windowAt(g, [x, Y, D + 0.03], 0, 0.86, wh, i, 'blue', i * 3)
  for (const s of [-1, 1])
    windowAt(
      g,
      [s * (W + 0.03), Y, 0.15],
      (s * PI) / 2,
      0.86,
      wh,
      4 + (s > 0),
      'blue',
      14 + s
    )
  doorAt(g, [1.05, y0, D + 0.03], 0.98, 1.9, PAINT_BLUE)
  roofShell(g, R, STRAW, { thick: 0.34, over: 0.8 })
  g.set(STONE, { ao: 210 })
  stone(g, [1.05, 0.1, D + 0.5], [1.5, 0.26, 0.6], rand)
  g.set(PLANK, { ao: 200 }).box(
    [-1.75, 0.62, D + 0.45],
    [2.3, 0.07, 0.36],
    0.015
  )
  for (const x of [-2.6, -0.9]) g.box([x, 0.4, D + 0.45], [0.1, 0.44, 0.3])
  pad(g, [-2.85, 0.65, D + 0.45], [-0.65, 0.65, D + 0.45], 0.4, 0.17, {
    seed: 9,
  })
  strings(g, 3.55, 2.3, D + 0.12, 3, rand)
  lantern(g, 1.95, 1.95, D + 0.3)
  g.set(IRON).box([1.95, 2.37, D + 0.16], [0.025, 0.025, 0.32])
  roofSnow(g, R)
  g.set(BARK)
  for (let x = -R.xr + 0.15; x <= R.xr; x += 0.9) {
    const y = R.top(x) + 0.1
    const t = rand.range(-0.06, 0.06)
    for (const s of [-1, 1])
      g.cyl(
        [x + t, y - 0.6, s * 0.66],
        [x - t, y + 0.6, -s * 0.4],
        0.042,
        0.032,
        5
      )
  }
  icicles(g, R, 0.34, rand, 7)
  drift(g, W + 0.12, D + 0.12, 0.58, 27, [0.2, 1.9])
  return {
    g,
    R,
    chimney: chimney(g, -1.3, -0.5, 4, R.top(-1.3) + 0.7, 0.6, 8),
    lamp: [-0.9, 1.6, D + 1.8],
    wall: [W, D],
  }
}

function proxy({ R, wall: [w, d] }) {
  const g = new Geo().set(SNOW)
  const hx = w + 0.15
  const hz = d + 0.1
  const n = 10
  g.patch(
    (u, v) => {
      const x = (u * 2 - 1) * hx
      const z = (1 - v * 2) * hz
      return [x, R.height(x, z) - 0.1, z]
    },
    n,
    n
  )
  return g
}

function standing(g, x, z, yaw, build, sink = 0.05) {
  const y = terrainH(x, z) - sink
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  g.push(trs([x, y, z], yaw))
  build(
    (lx, lz) => terrainH(x + lx * c + lz * s, z - lx * s + lz * c) - y - sink
  )
  g.pop()
}

function railPanel(g, a, b, rand) {
  const d = v3.norm([b[0] - a[0], 0, b[2] - a[2]])
  const s = [d[2], 0, -d[0]]
  const hs = [0.28, 0.55, 0.82, 1.08]
  hs.forEach((h, i) => {
    const o = i % 2 ? 0.055 : -0.055
    const j = () => h + rand.range(-0.06, 0.05)
    const p = v3.add(v3.mad(v3.mad(a, d, -0.28), s, o), [0, j(), 0])
    const q = v3.add(v3.mad(v3.mad(b, d, 0.28), s, -o), [0, j(), 0])
    g.set(PLANK, { snow: 75, ao: 215 }).cyl(
      p,
      q,
      rand.range(0.05, 0.066),
      rand.range(0.036, 0.05),
      5
    )
    if (i === 3)
      pad(g, v3.add(p, [0, 0.03, 0]), v3.add(q, [0, 0.025, 0]), 0.17, 0.15, {
        seed: a[0] + i,
        step: 0.34,
        nv: 4,
      })
    else if (rand() > 0.35)
      pad(
        g,
        v3.add(v3.lerp(p, q, rand.range(0.05, 0.25)), [0, 0.035, 0]),
        v3.add(v3.lerp(p, q, rand.range(0.7, 0.95)), [0, 0.03, 0]),
        0.11,
        0.07,
        { seed: a[2] + i, step: 0.5, nv: 3 }
      )
  })
}

function stakes(g, p, d, rand) {
  const s = [d[2], 0, -d[0]]
  for (const k of [-1, 1]) {
    const f = v3.add(v3.mad(p, s, k * 0.13), [0, -0.3, 0])
    const t = v3.add(v3.mad(p, s, -k * rand.range(0.02, 0.08)), [
      rand.range(-0.05, 0.05),
      rand.range(1.28, 1.5),
      0,
    ])
    g.set(BARK).cyl(f, t, 0.042, 0.03, 5)
    dome(g, t, 0.06, 0.09, { nu: 5, nv: 2, seed: k + p[0] })
  }
}

function wattlePanel(g, a, b, rand) {
  const n = 5
  const d = v3.norm([b[0] - a[0], 0, b[2] - a[2]])
  const s = [d[2], 0, -d[0]]
  const P = (i, y, o) => {
    const q = v3.lerp(a, b, i / n)
    return [q[0] + s[0] * o, q[1] + y, q[2] + s[2] * o]
  }
  for (let i = 0; i < n; i++) {
    const h = rand.range(1.12, 1.4)
    g.set(BARK).cyl(
      P(i, -0.3, 0),
      P(i, h, rand.range(-0.03, 0.03)),
      0.034,
      0.028,
      5
    )
    if (rand() < 0.16) jug(g, P(i, h - 0.2, 0), rand)
    else dome(g, P(i, h, 0), 0.055, 0.08, { nu: 5, nv: 2, seed: i })
  }
  for (let r = 0; r < 9; r++) {
    g.set(r % 3 ? BARK : PLANK, { ao: 130 + r * 12, snow: 60 })
    const w = rand.range(-0.02, 0.02)
    for (let i = 0; i < n; i++) {
      const o = ((i + r) % 2 ? 1 : -1) * 0.05
      g.cyl(
        P(i, 0.12 + r * 0.106 + w, o),
        P(i + 1, 0.12 + r * 0.106 - w, -o),
        0.055,
        0.055,
        3,
        { caps: false }
      )
    }
  }
  pad(g, P(-0.1, 1.04, 0), P(n + 0.1, 1.04, 0), 0.23, 0.16, {
    seed: a[0],
    step: 0.3,
    nv: 4,
  })
}

function jug(g, p, rand) {
  const k = rand.range(0.9, 1.15)
  const q = [
    [0.075, 0],
    [0.065, 0.06],
    [0.12, 0.13],
    [0.14, 0.2],
    [0.115, 0.28],
    [0.07, 0.33],
    [0.0, 0.335],
  ]
  g.push(trs(p, rand() * 6))
    .set(rand() < 0.6 ? MAT.SKIN : WHITEWASH, { ao: 220 })
    .lathe(
      q.map(([a, b]) => [a * k, b * k]),
      9
    )
    .pop()
  dome(g, [p[0], p[1] + 0.3 * k, p[2]], 0.1, 0.1, { nu: 8, nv: 3 })
}

function yardFence(g, h, line, kind, rand) {
  const c = Math.cos(h.yaw)
  const s = Math.sin(h.yaw)
  const W = line.map(([x, z]) => [h.x + x * c + z * s, h.z - x * s + z * c])
  const step = kind === 'wattle' ? 2.3 : 2.75
  const pts = []
  for (let i = 0; i < W.length - 1; i++) {
    const [a, b] = [W[i], W[i + 1]]
    const n = Math.max(
      1,
      Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)
    )
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = lerp(a[0], b[0], k / n)
      const z = lerp(a[1], b[1], k / n)
      pts.push([x, terrainH(x, z) - 0.06, z])
    }
  }
  const free = ([x, , z]) =>
    pathD(x, z) > 1.55 &&
    lakeD(x, z) > 2.8 &&
    Math.hypot(x - WELL.x, z - WELL.z) > 3.4 &&
    HUTS.every(o => {
      const X = (x - o.x) * Math.cos(o.yaw) - (z - o.z) * Math.sin(o.yaw)
      const Z = (x - o.x) * Math.sin(o.yaw) + (z - o.z) * Math.cos(o.yaw)
      return Math.abs(X) > 5.9 || Math.abs(Z) > 4.9
    })
  const ok = pts
    .slice(1)
    .map((b, i) =>
      [0, 0.25, 0.5, 0.75, 1].every(t => free(v3.lerp(pts[i], b, t)))
    )
    .map((v, i, all) => v && (all[i - 1] || all[i + 1]))
  pts.forEach((p, i) => {
    const L = ok[i - 1]
    const N = ok[i]
    if (!L && !N) return
    const q = N ? pts[i + 1] : pts[i - 1]
    const d = v3.mul(v3.norm([q[0] - p[0], 0, q[2] - p[2]]), N ? 1 : -1)
    if (kind === 'rail') {
      stakes(g, p, d, rand)
      if (N) railPanel(g, p, pts[i + 1], rand)
    } else if (N) wattlePanel(g, p, pts[i + 1], rand)
  })
}

function woodpile(g, x0, x1, z, depth, rows, rand) {
  for (let j = 0; j < rows; j++)
    for (let x = x0 + 0.08 + (j % 2) * 0.085; x < x1 - 0.05; x += 0.172) {
      const y = 0.09 + j * 0.152
      const r = rand.range(0.074, 0.092)
      const k = rand.range(-0.05, 0.05)
      log(g.set(BARK), [x, y, z - depth], [x, y, z + k], r, [0, 1, 0], {
        seg: 7,
        ao: 0.85,
      })
      g.set(STRAW)
      endCap(g, [x, y, z + k + 0.003], r * 0.92, 7)
    }
  g.set(PLANK)
  for (const x of [x0 - 0.04, x1 + 0.04])
    g.box(
      [x, rows * 0.08 + 0.05, z - depth / 2],
      [0.07, rows * 0.16 + 0.25, 0.09]
    )
  pad(
    g,
    [x0 - 0.1, rows * 0.152 + 0.03, z - depth / 2],
    [x1 + 0.1, rows * 0.152 + 0.03, z - depth / 2],
    depth + 0.1,
    0.2,
    { seed: x0, nv: 7 }
  )
}

function endCap(g, c, r, seg) {
  const n = [0, 0, 1]
  const k = g.vert(c, n, { ao: 255 })
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * PI * 2
    g.vert([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]], n, {
      ao: 140,
    })
    if (i < seg) g.i.push(k, k + 1 + i, k + 2 + i)
  }
}

function haystack(g, r, h, seed) {
  const body = (a, v) => {
    const n = noise2(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6 + v * 2.5)
    const b =
      v < 0.3
        ? lerp(0.86, 1.03, smoothstep(0, 0.3, v))
        : 1.03 * Math.pow(1 - ((v - 0.3) / 0.7) ** 1.5, 0.75)
    return [Math.max(0.06, r * b * (0.93 + 0.14 * n)), v * h]
  }
  revolve(g.set(STRAW), [0, 0, 0], body, 18, 9, (u, v) => ({
    ao: 255 * lerp(0.45, 1, smoothstep(0, 0.35, v)),
    snow: 70,
  }))
  revolve(
    g.set(SNOW),
    [0, 0, 0],
    (a, v) => {
      const n = noise2(Math.cos(a) * 1.4 + seed * 2, Math.sin(a) * 1.4)
      const v0 = 0.36 + 0.24 * n
      const [R, y] = body(a, lerp(v0, 0.995, clamp(v * 1.1 - 0.1)))
      const t = v < 0.1 ? -0.03 : 0.2 * Math.min(1, 0.35 + v * 3)
      return [R + t * 0.75, y + t * 0.6]
    },
    18,
    9
  )
  g.set(BARK).cyl([0, h - 0.3, 0], [0.05, h + 0.75, 0.02], 0.05, 0.035, 6)
  dome(g, [0.05, h + 0.74, 0.02], 0.09, 0.12, { nu: 7, nv: 3 })
}

function oborih(g, ground) {
  const e = 1.55
  const H = 4.7
  const yr = 3.05
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      g.set(BARK).cyl(
        [i * e, ground(i * e, j * e) - 0.2, j * e],
        [i * e * 1.02, H, j * e * 1.02],
        0.085,
        0.06,
        7
      )
      dome(g, [i * e * 1.02, H, j * e * 1.02], 0.11, 0.14, { nu: 7, nv: 3 })
    }
  g.set(LOG, { ao: 200 })
  for (const s of [-1, 1]) {
    beam(g, [-e - 0.35, 0.32, s * e], [e + 0.35, 0.32, s * e], 0.15)
    beam(g, [s * e, 0.45, -e - 0.35], [s * e, 0.45, e + 0.35], 0.15)
    beam(g, [-e - 0.3, yr, s * e], [e + 0.3, yr, s * e], 0.12)
    beam(g, [s * e, yr + 0.1, -e - 0.3], [s * e, yr + 0.1, e + 0.3], 0.12)
  }
  const sq = (a, k) =>
    lerp(1, 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k)
  revolve(
    g.set(STRAW),
    [0, 0.4, 0],
    (a, v) => {
      const n = noise2(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + v * 3)
      return [
        Math.max(
          0.05,
          1.42 *
            sq(a, 0.7) *
            (v < 0.75
              ? 0.94 + 0.12 * n
              : Math.sqrt(Math.max(0, 1 - ((v - 0.75) / 0.25) ** 2)))
        ),
        v * 2.35,
      ]
    },
    20,
    9,
    (u, v) => ({ ao: 255 * lerp(1, 0.4, smoothstep(0.5, 1, v)) })
  )
  const roof = (a, v) => [1.98 * sq(a, 0.9) * (1 - v * 0.985), v * 1.35]
  revolve(g.set(SHINGLE, { snow: 60 }), [0, yr + 0.18, 0], roof, 24, 3)
  revolve(
    g.set(PLANK, { ao: 90 }),
    [0, yr + 0.16, 0],
    (a, v) => [1.98 * sq(a, 0.9) * v + 0.01, 0],
    24,
    1
  )
  revolve(
    g.set(SNOW),
    [0, yr + 0.2, 0],
    (a, v) => {
      const n = noise2(Math.cos(a) * 1.8 + 9, Math.sin(a) * 1.8 + v * 2)
      const w = clamp(v * 1.2 - 0.2)
      const [R, y] = roof(a, w)
      const t = 0.3 * (0.8 + 0.4 * n) * (v < 0.17 ? v * 5.9 : 1)
      return [
        R * (1 + 0.04 * Math.sin(clamp(v * 5.9) * PI)) + 0.05,
        y + t - 0.03,
      ]
    },
    20,
    9
  )
}

function well(g, ground, rand) {
  const w = 0.66
  const r = 0.1
  for (const s of [-1, 1]) {
    logWall(g, [-w, 0, s * w], [1, 0, 0], w * 2, [0, 0, s], {
      y0: -0.1,
      rows: 5,
      r,
      odd: 0,
      ext: 0.24,
      rand,
    })
    logWall(g, [s * w, 0, -w], [0, 0, 1], w * 2, [s, 0, 0], {
      y0: -0.1,
      rows: 5,
      r,
      odd: 1,
      ext: 0.24,
      rand,
    })
  }
  g.set(IRON, { ao: 0 }).quad(
    [-w, 0.55, w],
    [w, 0.55, w],
    [w, 0.55, -w],
    [-w, 0.55, -w]
  )
  for (const s of [-1, 1]) {
    pad(g, [-w - 0.24, 0.86, s * w], [w + 0.24, 0.86, s * w], 0.27, 0.19, {
      seed: 3 + s,
      step: 0.2,
    })
    pad(g, [s * w, 0.95, -w - 0.2], [s * w, 0.95, w + 0.2], 0.27, 0.19, {
      seed: 6 + s,
      step: 0.2,
    })
  }
  const px = -2.7
  const py = 3.5
  const a = 0.6
  const P = l => [px + Math.cos(a) * l, py + Math.sin(a) * l, 0]
  g.set(BARK).cyl([px, ground(px, 0) - 0.3, 0], [px, 3.0, 0], 0.17, 0.125, 8)
  for (const s of [-1, 1]) {
    g.set(BARK).cyl(
      [px, 2.85, s * 0.02],
      [px + 0.04, 3.85, s * 0.27],
      0.1,
      0.06,
      7
    )
    dome(g, [px + 0.04, 3.85, s * 0.27], 0.1, 0.13, { nu: 7, nv: 3 })
  }
  g.set(BARK)
    .cyl([px, py - 0.02, -0.33], [px, py - 0.02, 0.33], 0.035, 0.035, 6)
    .cyl(P(-2.7), P(0), 0.115, 0.095, 8)
    .cyl(P(0), P(3.3), 0.095, 0.05, 8)
  pad(
    g,
    v3.add(P(-2.6), [0, 0.08, 0]),
    v3.add(P(-0.15), [0, 0.07, 0]),
    0.19,
    0.12,
    { seed: 2, nv: 4 }
  )
  pad(
    g,
    v3.add(P(0.15), [0, 0.07, 0]),
    v3.add(P(3.25), [0, 0.03, 0]),
    0.14,
    0.1,
    { seed: 8, nv: 4 }
  )
  const b = P(-2.45)
  for (const [y, x] of [
    [-0.24, 0],
    [-0.13, 0.22],
    [-0.13, -0.24],
  ])
    stone(g.set(STONE), [b[0] + x, b[1] + y, 0], [0.34, 0.3, 0.4], rand)
  g.set(IRON).box([b[0], b[1] - 0.05, 0], [0.4, 0.05, 0.46])
  const t = P(3.25)
  g.set(BARK).cyl(t, [t[0], 1.55, 0], 0.028, 0.022, 5, { caps: false })
  g.push(trs([t[0], 1.12, 0]))
    .set(PLANK)
    .lathe(
      [
        [0.0, 0],
        [0.13, 0],
        [0.165, 0.34],
      ],
      10
    )
    .set(IRON)
    .lathe(
      [
        [0.146, 0.08],
        [0.15, 0.12],
      ],
      10
    )
    .lathe(
      [
        [0.165, 0.27],
        [0.17, 0.31],
      ],
      10
    )
    .pop()
  g.set(IRON)
    .cyl([t[0] - 0.15, 1.45, 0], [t[0], 1.62, 0], 0.009, 0.009, 4)
    .cyl([t[0] + 0.15, 1.45, 0], [t[0], 1.62, 0], 0.009, 0.009, 4)
  dome(g, [t[0], 1.42, 0], 0.15, 0.11, { nu: 9, nv: 3 })
  stone(g.set(STONE), [1.15, 0.12, 0.25], [0.5, 0.2, 0.7], rand)
}

function hive(g, k) {
  g.set(PLANK, { ao: 170 })
    .box([0, 0.14, 0], [0.5, 0.3, 0.5])
    .set([PAINT_BLUE, WHITEWASH, STRAW][k % 3], { ao: 225 })
    .box([0, 0.58, 0], [0.56, 0.62, 0.52], 0.02)
    .set(IRON, { ao: 60 })
    .box([0, 0.42, 0.262], [0.22, 0.035, 0.01])
    .set(PLANK)
    .box([0, 0.36, 0.3], [0.32, 0.03, 0.1])
    .box([0, 0.92, 0], [0.7, 0.06, 0.68])
  dome(g, [0, 0.93, 0], 0.4, 0.3, { seed: k, sq: 0.6, nu: 12 })
}

function sledge(g) {
  const curve = [
    [-1.05, 0.05],
    [0.7, 0.05],
    [0.95, 0.1],
    [1.15, 0.24],
    [1.24, 0.42],
    [1.2, 0.58],
  ]
  g.set(PLANK, { ao: 230 })
  for (const s of [-1, 1]) {
    for (let i = 0; i < curve.length - 1; i++)
      beam(
        g,
        [s * 0.38, curve[i][1], curve[i][0]],
        [s * 0.38, curve[i + 1][1], curve[i + 1][0] + 0.02],
        0.06,
        0.08
      )
    for (const z of [-0.8, -0.1, 0.6])
      g.box([s * 0.38, 0.22, z], [0.055, 0.32, 0.07])
    beam(g, [s * 0.38, 0.4, -1.05], [s * 0.38, 0.42, 1.18], 0.06)
  }
  for (let i = 0; i < 6; i++)
    g.box([-0.4 + i * 0.16, 0.46, -0.12], [0.135, 0.035, 1.85], 0.01)
  g.box([0, 0.42, 1.2], [0.9, 0.05, 0.05])
  g.set(PAINT_RED).box([0, 0.415, -1.05], [0.86, 0.06, 0.04])
  pad(g, [0, 0.47, -1.05], [0, 0.47, 0.72], 0.9, 0.2, {
    seed: 5,
    nv: 8,
    step: 0.18,
    round: 0.4,
  })
  g.set(BARK)
    .cyl([0.36, 0.5, 1.22], [0.1, 0.06, 2.3], 0.014, 0.014, 4, { caps: false })
    .cyl([-0.36, 0.5, 1.22], [0.1, 0.06, 2.3], 0.014, 0.014, 4, { caps: false })
}

function jetty(g, L, deck, rand) {
  for (let z = 0.6; z <= L; z += 1.85) {
    for (const s of [-1, 1]) {
      const top =
        deck + (z > L - 1.9 || rand() < 0.35 ? rand.range(0.3, 0.55) : -0.06)
      g.set(BARK).cyl(
        [s * 0.86, deck - 2.2, z],
        [s * 0.84, top, z],
        0.1,
        0.085,
        7
      )
      if (top > deck)
        dome(g, [s * 0.84, top, z], 0.13, 0.17, { nu: 8, nv: 3, seed: z })
    }
    g.set(LOG, { ao: 170 })
    beam(g, [-1.05, deck - 0.14, z], [1.05, deck - 0.14, z], 0.14)
  }
  g.set(LOG, { ao: 150 })
  for (const s of [-1, 1])
    beam(
      g,
      [s * 0.62, deck - 0.05, -0.4],
      [s * 0.62, deck - 0.05, L + 0.1],
      0.11
    )
  for (let z = -0.3; z < L + 0.15; z += 0.23)
    g.set(PLANK, { ao: 235, snow: 80 })
      .push(
        trs(
          [rand.range(-0.05, 0.05), deck + 0.03, z],
          rand.range(-0.03, 0.03),
          1,
          0,
          rand.range(-0.012, 0.012)
        )
      )
      .box([0, 0, 0], [1.95, 0.055, 0.2], 0.01)
      .pop()
  pad(g, [-0.2, deck + 0.03, -0.6], [0.05, deck + 0.04, L - 0.35], 1.35, 0.15, {
    seed: 3,
    nv: 8,
    round: 0.6,
  })
  for (const s of [-1, 1])
    pad(
      g,
      [s * 0.8, deck + 0.04, 0.3],
      [s * 0.76, deck + 0.04, L * (s > 0 ? 0.55 : 0.3)],
      0.42,
      0.09,
      { seed: s + 4, round: 0.3 }
    )
}

function boat(g) {
  const L = 4.1
  const hull = (u, f, o = 0) => {
    const k = u * 2 - 1
    const w = 0.72 * Math.pow(Math.max(0, 1 - Math.abs(k) ** 2.6), 0.62) + 0.03
    const H = 0.52 - 0.1 * k * k
    return [
      -Math.cos(f) * (w + o),
      Math.pow(Math.sin(f), 0.72) * (H + o) - 0.1 * k * k + 0.16,
      (k * L) / 2,
    ]
  }
  g.set(LOG)
  for (const z of [-1, 1]) g.cyl([-1, 0.08, z], [1, 0.1, z], 0.1, 0.09, 7)
  g.patch(
    (u, v) => hull(u, lerp(0.001, PI - 0.001, v)),
    18,
    12,
    (u, v) => ({ ao: 255 * lerp(0.6, 1, Math.sin(v * PI)) })
  )
  g.set(PLANK)
  for (const s of [-1, 1])
    for (let i = 0; i < 10; i++)
      beam(
        g,
        hull(i / 10, s > 0 ? PI - 0.02 : 0.02, 0.02),
        hull((i + 1) / 10, s > 0 ? PI - 0.02 : 0.02, 0.02),
        0.05,
        0.09
      )
  g.set(SNOW).patch(
    (u, v) => {
      const n = noise2(u * 5, 3.3)
      const e = Math.min(1, Math.sqrt(Math.min(u, 1 - u) * 9))
      const f = lerp(0.95 - 0.35 * n, PI - 0.8 - 0.35 * noise2(u * 4, 8), v)
      const r = Math.sin(v * PI)
      return hull(
        lerp(0.07, 0.95, u),
        f,
        (0.2 * Math.pow(r, 0.6) - 0.03) * (0.25 + 0.75 * e) * (0.85 + 0.35 * n)
      )
    },
    20,
    10
  )
}

function buildProps() {
  const solid = new LodGeo()
  const thin = new LodGeo()
  const rand = rng(91)
  const inYard = (h, x, z) => [
    h.x + x * Math.cos(h.yaw) + z * Math.sin(h.yaw),
    h.z - x * Math.sin(h.yaw) + z * Math.cos(h.yaw),
  ]
  const yards = [
    [
      0,
      'rail',
      [
        [-7.6, -6],
        [-8.2, 1],
        [-7.4, 6.2],
        [-2, 7.4],
        [5.4, 7.6],
        [8.4, 3.4],
        [8.6, -5],
      ],
    ],
    [
      1,
      'rail',
      [
        [-8.4, 0],
        [-7.4, 6.6],
        [2, 7.8],
        [7.6, 6.8],
        [8.8, 0],
        [8.2, -6],
      ],
    ],
    [
      2,
      'wattle',
      [
        [-7.2, 0],
        [-6.8, 6.6],
        [6.6, 6.9],
        [7.4, 0.5],
      ],
    ],
    [
      3,
      'rail',
      [
        [-7.8, 4],
        [-6, 7.4],
        [6.5, 7.6],
        [8, 1],
        [8, -5],
      ],
    ],
    [
      4,
      'rail',
      [
        [-8.5, -3],
        [-8, 5.5],
        [-3, 7.3],
        [6.6, 7],
        [8.2, 0],
      ],
    ],
    [
      5,
      'wattle',
      [
        [-7.4, -1],
        [-7, 6.2],
        [6.8, 6.8],
        [7.4, 0],
      ],
    ],
    [
      6,
      'rail',
      [
        [-8.2, -2],
        [-7.6, 6.8],
        [7, 7],
        [8.4, -1],
      ],
    ],
  ]
  for (const [i, kind, line] of yards)
    yardFence(thin, HUTS[i], line, kind, rand)
  standing(
    solid,
    WELL.x,
    WELL.z,
    WELL.yaw,
    ground => well(solid, ground, rand),
    0.02
  )
  for (const [i, x, z, r, h, sd] of [
    [2, 6.9, -2.6, 1.45, 3.5, 3],
    [1, 7.4, -2.8, 1.6, 3.9, 7],
    [5, -7, -2.4, 1.5, 3.6, 12],
  ]) {
    const [X, Z] = inYard(HUTS[i], x, z)
    standing(solid, X, Z, i, () => haystack(solid, r, h, sd), 0.15)
  }
  {
    const [X, Z] = inYard(HUTS[4], 7.6, -1.5)
    standing(solid, X, Z, 0.5, ground => oborih(solid, ground), 0.05)
  }
  for (const [i, x0, x1, z, rows] of [
    [0, -4.1, -1.75, 3.75, 5],
    [3, 1.75, 4.1, 3.75, 5],
  ]) {
    const h = HUTS[i]
    solid.push(trs([h.x, h.y, h.z], h.yaw))
    woodpile(solid, x0, x1, z, 0.5, rows, rand)
    solid.pop()
  }
  for (const [i, x, z, n] of [
    [5, -6.1, 3.4, 4],
    [2, 5.9, 3.2, 3],
  ])
    for (let k = 0; k < n; k++) {
      const [X, Z] = inYard(
        HUTS[i],
        x + k * 0.12 * (i > 3 ? 1 : -1),
        z - k * 0.95
      )
      standing(thin, X, Z, HUTS[i].yaw + rand.range(-0.15, 0.15), () =>
        hive(thin, k + i)
      )
    }
  standing(thin, -8.2, 6.6, 2.3, () => sledge(thin), 0.03)
  thin.push(trs([-14.7, 0, 7.0], 0.2))
  jetty(thin, 7.2, 0.62, rand)
  thin.pop()
  standing(solid, -19.4, 7.0, 1.15, () => boat(solid), 0.24)
  return { solid, thin }
}

const FRONT = 3
const SIZE = [1, 1, 1.03, 0.97, 0.94, 0.98, 1.05]

export function addHuts(scene) {
  const place = (h, p, k) => [
    h.x + (p[0] * Math.cos(h.yaw) + p[2] * Math.sin(h.yaw)) * k,
    h.y + p[1] * k,
    h.z + (p[2] * Math.cos(h.yaw) - p[0] * Math.sin(h.yaw)) * k,
  ]
  const chimneys = []
  const lamps = []
  const types = []
  ;[hutsul, boyko, lime].forEach((make, v) => {
    const inst = HUTS.map((h, id) => ({
      x: h.x,
      y: h.y,
      z: h.z,
      s: SIZE[id],
      yaw: h.yaw,
      id,
      seed: (id * 0.37 + 0.13) % 1,
    })).filter(i => HUTS[i.id].variant === v)
    const near = make(true)
    types.push(near)
    scene.add(
      near.g.build(),
      inst.filter(i => i.id < FRONT),
      { views: 'mrs', label: 'hut' + v }
    )
    scene.add(
      make(false).g.build(),
      inst.filter(i => i.id >= FRONT),
      { views: 'mrs', label: 'hutFar' + v }
    )
    scene.add(proxy(near).build(), inst, { views: 't', label: 'hutProxy' + v })
  })
  HUTS.forEach((h, id) => {
    const t = types[h.variant]
    chimneys.push({ pos: place(h, t.chimney, SIZE[id]), id })
    lamps.push({ pos: place(h, t.lamp, SIZE[id]), radius: 15 })
  })
  const { solid, thin } = buildProps()
  scene.add(solid.build(), [{ x: 0, y: 0, z: 0 }], { label: 'yardSolid' })
  scene.add(thin.build(), [{ x: 0, y: 0, z: 0 }], {
    views: 'mrs',
    label: 'yardThin',
  })
  return { chimneys, lamps }
}
