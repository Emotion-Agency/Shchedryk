import {
  v3,
  trs,
  mulM,
  xform,
  clamp,
  lerp,
  smoothstep,
  damp,
  noise2,
  rng,
} from './math.js'
import { Geo, MAT } from './geo.js'
import { CHURCH, HUTS, TREE, MOON_DIR, terrainH } from './world.js'

const { sin, cos, PI, hypot, min, max, abs, round } = Math
const TAU = PI * 2
const UP = [0, 1, 0]
const CY = cos(CHURCH.yaw)
const SY = sin(CHURCH.yaw)
const yard = (x, z) => [CHURCH.x + x * CY + z * SY, CHURCH.z - x * SY + z * CY]
const ground = (x, z) => terrainH(...yard(x, z)) - CHURCH.y

const rect = (hx, hz, x = 0, z = 0) => [
  [x + hx, z + hz],
  [x + hx, z - hz],
  [x - hx, z - hz],
  [x - hx, z + hz],
]

const ngon = (n, r, x = 0, z = 0) =>
  n === 4
    ? rect(r, r, x, z)
    : Array.from({ length: n }, (_, k) => {
        const t = ((k - 0.5) * TAU) / n
        const R = r / cos(PI / n)
        return [x + R * cos(t), z - R * sin(t)]
      })

const edgeN = (a, b) => {
  const l = hypot(b[0] - a[0], b[1] - a[1])
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
}

const miters = p =>
  p.map((v, k) => {
    const a = edgeN(p[(k + p.length - 1) % p.length], v)
    const b = edgeN(v, p[(k + 1) % p.length])
    const d = 1 + a[0] * b[0] + a[1] * b[1]
    return [(a[0] + b[0]) / d, (a[1] + b[1]) / d]
  })

const grow = (p, d) => {
  const m = miters(p)
  return p.map((v, k) => [v[0] + m[k][0] * d, v[1] + m[k][1] * d])
}

function sheet(g, P, { wrap = false, o } = {}) {
  const R = P.length
  const C = P[0].length
  const k = g.count
  const at = (r, c) =>
    P[clamp(r, 0, R - 1)][wrap ? (c + C) % C : clamp(c, 0, C - 1)]
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) {
      let n = v3.cross(
        v3.sub(at(r, c + 1), at(r, c - 1)),
        v3.sub(at(r + 1, c), at(r - 1, c))
      )
      n = v3.len(n) < 1e-9 ? UP : v3.norm(n)
      g.vert(P[r][c], n, o?.(r, c, P[r][c], n))
    }
  for (let r = 0; r < R - 1; r++)
    for (let c = 0; c < (wrap ? C : C - 1); c++) {
      const a = k + r * C + c
      const b = k + r * C + ((c + 1) % C)
      g.i.push(a, b, b + C, a, b + C, a + C)
    }
}

function skin(g, poly, prof) {
  const M = miters(poly)
  const n = poly.length
  poly.forEach((a, k) => {
    const b = poly[(k + 1) % n]
    const N = edgeN(a, b)
    const P = (v, m, d, y) => [v[0] + m[0] * d, y, v[1] + m[1] * d]
    for (let i = 0; i < prof.length - 1; i++) {
      const [d0, y0, a0 = 1] = prof[i]
      const [d1, y1, a1 = 1] = prof[i + 1]
      const l = hypot(d1 - d0, y1 - y0)
      const nn = [(N[0] * (y1 - y0)) / l, (d0 - d1) / l, (N[1] * (y1 - y0)) / l]
      const q = g.vert(P(a, M[k], d0, y0), nn, { ao: a0 * 255 })
      g.vert(P(b, M[(k + 1) % n], d0, y0), nn, { ao: a0 * 255 })
      g.vert(P(b, M[(k + 1) % n], d1, y1), nn, { ao: a1 * 255 })
      g.vert(P(a, M[k], d1, y1), nn, { ao: a1 * 255 })
      g.i.push(q, q + 1, q + 2, q, q + 2, q + 3)
    }
  })
}

function logWall(g, poly, y0, y1, { d = 0.28, ends = false, top = 0.55 } = {}) {
  const M = miters(poly)
  const n = poly.length
  const cnt = max(1, round((y1 - y0) / d))
  const h = (y1 - y0) / cnt
  const r = h / 2
  poly.forEach((a, k) => {
    const b = poly[(k + 1) % n]
    const N = edgeN(a, b)
    const dir = [N[1], -N[0]]
    const convex = j => {
      const p = poly[(j + n - 1) % n]
      const q = poly[j]
      const s = poly[(j + 1) % n]
      const A = edgeN(p, q)
      const B = edgeN(q, s)
      return A[0] * B[1] - A[1] * B[0] < -0.5
    }
    for (let i = 0; i < cnt; i++) {
      const yc = y0 + (i + 0.5) * h
      const shade = lerp(1, top, smoothstep(0.45, 1, (i + 1) / cnt))
      const q = g.count
      for (let j = 0; j <= 3; j++) {
        const f = (j / 3 - 0.5) * 2.7
        const c = cos(f)
        const s = sin(f)
        const off = (c - 0.45) * r
        const ao = { ao: 255 * shade * (0.35 + 0.65 * c) }
        for (const [v, m] of [
          [a, M[k]],
          [b, M[(k + 1) % n]],
        ])
          g.vert(
            [v[0] + m[0] * off, yc + s * r, v[1] + m[1] * off],
            [N[0] * c, s, N[1] * c],
            ao
          )
      }
      for (let j = 0; j < 3; j++) {
        const t = q + j * 2
        g.i.push(t, t + 1, t + 3, t, t + 3, t + 2)
      }
      if (ends)
        for (const [v, s, j] of [
          [a, 1, k],
          [b, -1, (k + 1) % n],
        ])
          if (convex(j)) {
            const y = yc + (k % 2 ? r * 0.5 : -r * 0.5)
            const len = s * (0.24 + 0.05 * noise2(i * 3.1, k * 7.7))
            const f = [v[0] - N[0] * r * 0.5, y, v[1] - N[1] * r * 0.5]
            g.cyl(
              f,
              [f[0] - dir[0] * len, y, f[2] - dir[1] * len],
              r * 0.9,
              r * 0.9,
              6,
              { o: { ao: 215 * shade } }
            )
          }
    }
  })
}

function softRing(poly, step, soft) {
  const n = poly.length
  const M = miters(poly)
  const L = poly.map((a, k) =>
    hypot(poly[(k + 1) % n][0] - a[0], poly[(k + 1) % n][1] - a[1])
  )
  const sum = L.reduce((a, b) => a + b, 0)
  const N = max(16, round(sum / step))
  const at = s => {
    s = ((s % sum) + sum) % sum
    let k = 0
    while (s > L[k] && k < n - 1) s -= L[k++]
    const t = s / L[k]
    const j = (k + 1) % n
    return [
      lerp(poly[k][0], poly[j][0], t),
      lerp(poly[k][1], poly[j][1], t),
      lerp(M[k][0], M[j][0], t),
      lerp(M[k][1], M[j][1], t),
    ]
  }
  return Array.from({ length: N }, (_, i) => {
    const r = [0, 0, 0, 0]
    ;[1, 2, 3, 2, 1].forEach((w, k) =>
      at((i / N) * sum + ((k - 2) * soft) / 2).forEach((v, c) => {
        r[c] += (v * w) / 9
      })
    )
    return { a: [r[0], r[1]], m: [r[2], r[3]] }
  })
}

function snowRoof(
  g,
  eave,
  prof,
  { t = 0.24, seed = 1, step = 0.24, soft = 0.45, bare = 1, rows = 5 } = {}
) {
  const ring = softRing(eave, step, soft)
  const len = [0]
  for (let i = 1; i < prof.length; i++)
    len.push(
      len[i - 1] +
        hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1])
    )
  const L = len[len.length - 1]
  const on = s => {
    s = clamp(s, 0, L)
    let i = 1
    while (i < prof.length - 1 && s > len[i]) i++
    const f = (s - len[i - 1]) / (len[i] - len[i - 1])
    const A = prof[i - 1]
    const B = prof[i]
    const l = len[i] - len[i - 1]
    return [
      lerp(A[0], B[0], f),
      lerp(A[1], B[1], f),
      (B[1] - A[1]) / l,
      (A[0] - B[0]) / l,
    ]
  }
  const P = Array.from({ length: rows + 5 }, () => [])
  for (const { a, m } of ring) {
    const X = a[0] * 0.9 + seed * 17.3
    const Z = a[1] * 0.9 + seed * 5.7
    const n1 = noise2(X, Z)
    const n2 = noise2(X * 2.7 + 9, Z * 2.7)
    const T = t * (0.72 + 0.5 * n1 + 0.16 * n2)
    const slid =
      bare *
      0.42 *
      L *
      0.5 *
      smoothstep(0.6, 0.86, noise2(X * 0.8 + 40, Z * 0.8 + 3))
    const sag = 0.6 + 0.8 * n2
    const put = (row, off, y) =>
      P[row].push([a[0] + m[0] * off, y, a[1] + m[1] * off])
    const E = on(slid)
    const hang = slid > 0.02 ? 0.35 : 1
    put(0, E[0] - 0.1, E[1] - 0.05)
    put(1, E[0] + 0.06 * hang, E[1] - 0.15 * sag * hang)
    put(2, E[0] + (0.1 + T * 0.32) * hang, E[1] - 0.05 * sag * hang)
    put(3, E[0] + (0.1 + T * 0.36) * hang, E[1] + T * 0.42)
    put(4, E[0] + (0.02 + T * 0.14) * hang, E[1] + T * 0.84)
    for (let r = 0; r < rows; r++) {
      const u = (r + 1) / rows
      const q = on(slid + (L - slid) * u)
      const pile = T * (1 + 0.15 * u * u * u + 0.12 * sin(u * PI))
      put(
        5 + r,
        q[0] + q[2] * pile * (1 - u * 0.75),
        q[1] + q[3] * pile + (u === 1 ? 0.04 : 0)
      )
    }
  }
  g.set(MAT.SNOW)
  sheet(g, P, {
    wrap: true,
    o: r => ({ ao: r < 2 ? 130 : r === rows + 4 ? 170 : 255 }),
  })
}

function loaf(g, a, b, w, h, seed = 0, step = 0.35) {
  const L = v3.len(v3.sub(b, a))
  const d = v3.mul(v3.sub(b, a), 1 / L)
  const c = v3.norm(v3.cross(d, UP))
  const n = max(3, round(L / step))
  const P = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const end = min(1, (min(u, 1 - u) * L) / (h * 0.9))
    const e = Math.sqrt(1 - (1 - end) ** 2)
    const H =
      h * (0.65 + 0.7 * noise2(u * L * 1.3 + seed * 13.7, seed * 3.1)) * e
    const W =
      w * (0.82 + 0.3 * noise2(u * L * 1.7 + seed, 77)) * (0.55 + 0.45 * e)
    const o = v3.mad(a, d, u * L)
    P.push(
      [-1.05, -0.85, -0.45, 0, 0.45, 0.85, 1.05].map(x => {
        const p = v3.mad(o, c, x * W * 0.5)
        p[1] += H * Math.sqrt(max(0, 1 - (x / 1.05) ** 2)) - 0.03
        return p
      })
    )
  }
  g.set(MAT.SNOW)
  sheet(g, P)
}

function gable(g, { z0, z1, w, y0, y1, t = 0.26, seed = 1 }) {
  const th = 0.09
  const k = (y1 - y0) / w
  g.set(MAT.SHINGLE)
  for (const s of [1, -1]) {
    const A = (x, y, z) => [s * x, y, z]
    const q = (a, b, c, d, o) =>
      s > 0 ? g.quad(a, b, c, d, o) : g.quad(d, c, b, a, o)
    q(A(w, y0, z1), A(w, y0, z0), A(0, y1, z0), A(0, y1, z1))
    q(
      A(w, y0 - th, z0),
      A(w, y0 - th, z1),
      A(0, y1 - th, z1),
      A(0, y1 - th, z0),
      { ao: 90 }
    )
    q(A(w, y0 - th, z1), A(w, y0 - th, z0), A(w, y0, z0), A(w, y0, z1))
    q(A(0, y1 - th, z1), A(w, y0 - th, z1), A(w, y0, z1), A(0, y1, z1))
  }
  const n = max(3, round((z1 - z0) / 0.3))
  const rows = [
    [z1 - 0.02, -0.12],
    [z1 + 0.07, 0.25],
    [z1 + 0.06, 0.72],
    [z1 - 0.06, 0.97],
  ]
  for (let i = 1; i < n; i++) rows.push([lerp(z1 - 0.06, z0 + 0.06, i / n), 1])
  rows.push(
    [z0 + 0.06, 0.97],
    [z0 - 0.06, 0.72],
    [z0 - 0.07, 0.25],
    [z0 + 0.02, -0.12]
  )
  const line = [
    [-0.98, -0.05, 0],
    [-1, -0.09, 0.04],
    [-1, -0.02, 0.12],
    [-1, 0.45, 0.1],
  ]
  const P = rows.map(([z, e]) => {
    const T = x =>
      t * (0.75 + 0.55 * noise2(x * 1.4 + seed * 9, z * 1.4 + seed))
    const lip = s =>
      line.map(([x, y, o]) => [
        s * (w * -x + o * max(0, e)),
        y0 +
          (y > 0
            ? y * T(s * w) * max(0, e)
            : y * (0.6 + noise2(z * 2.1, seed * 3 + s))),
        z,
      ])
    const mid = [-0.93, -0.66, -0.36, -0.12, 0.12, 0.36, 0.66, 0.93].map(u => {
      const x = u * w
      return [x, y1 - k * (hypot(x, 0.14) - 0.05) + T(x) * e * 1.1, z]
    })
    return [...lip(-1), ...mid, ...lip(1).reverse()]
  })
  g.set(MAT.SNOW)
  sheet(g, P)
}

function loft(g, rings, seg = 14, { wave = 0, o } = {}) {
  const k = wave ? 4 : 0
  sheet(
    g,
    rings.map(([y, rx, rz = rx, cz = 0]) =>
      Array.from({ length: seg }, (_, i) => {
        const t = (i / seg) * TAU
        const f =
          1 + wave * cos(t * k + y * 2) * (rings[0][0] + 0.5 > y ? 1 : 0)
        return [cos(t) * rx * f, y, cz - sin(t) * rz * f]
      })
    ),
    { wrap: true, o: o ?? (r => ({ ao: (rings[r][4] ?? 1) * 255 })) }
  )
}

const ball = (g, c, r, [sx, sy, sz] = [1, 1, 1], seg = 10, n = 6) => {
  g.push(trs(c))
  loft(
    g,
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n - 0.5) * PI
      return [
        sin(a) * r * sy,
        max(1e-4, cos(a) * r * sx),
        max(1e-4, cos(a) * r * sz),
      ]
    }),
    seg
  )
  g.pop()
}

function archWindow(
  g,
  w,
  h,
  { aux = 0, f = 0.09, back = 0.03, front = 0.11, bars = 2, snow = 0.1 } = {}
) {
  const r = w / 2
  const hs = h - r
  const arc = R => [
    [R, 0],
    ...Array.from({ length: 9 }, (_, i) => [
      cos((i / 8) * PI) * R,
      hs + sin((i / 8) * PI) * R,
    ]),
    [-R, 0],
  ]
  const A = arc(r)
  const B = arc(r + f)
  const at = ([x, y], z) => [x, y, z]
  g.set(MAT.GLASS, { aux })
  for (let i = 0; i < A.length; i++)
    g.tri([0, hs * 0.6, back], at(A[i], back), at(A[(i + 1) % A.length], back))
  g.set(MAT.PLANK)
  for (let i = 0; i < A.length - 1; i++) {
    g.quad(
      at(A[i], front),
      at(B[i], front),
      at(B[i + 1], front),
      at(A[i + 1], front)
    )
    g.quad(
      at(A[i], back),
      at(A[i], front),
      at(A[i + 1], front),
      at(A[i + 1], back),
      { ao: 150 }
    )
    g.quad(
      at(B[i], front),
      at(B[i], -0.1),
      at(B[i + 1], -0.1),
      at(B[i + 1], front)
    )
  }
  if (bars) {
    const b = min(0.05, w * 0.1)
    g.box([0, h / 2, back + 0.02], [b, h, 0.04])
    for (let i = 1; i <= bars; i++)
      g.box([0, (hs * i) / bars, back + 0.02], [w, b, 0.04])
  }
  g.box([0, -0.04, front * 0.7], [w + f * 3, 0.08, front * 1.6])
  if (snow)
    loaf(
      g,
      [-w / 2 - f, 0, front],
      [w / 2 + f, 0, front],
      0.18,
      snow,
      aux,
      0.15
    )
}

function lantern(g, s, aux = 0) {
  g.set(MAT.GLASS, { aux }).box(
    [0, -0.62 * s, 0],
    [0.56 * s, 0.72 * s, 0.56 * s],
    0.05 * s
  )
  g.set(MAT.IRON)
  for (const x of [1, -1])
    for (const z of [1, -1])
      g.box(
        [x * 0.3 * s, -0.62 * s, z * 0.3 * s],
        [0.07 * s, 0.8 * s, 0.07 * s]
      )
  g.box([0, -1.04 * s, 0], [0.74 * s, 0.09 * s, 0.74 * s])
  g.cyl([0, -0.24 * s, 0], [0, -0.02 * s, 0], 0.5 * s, 0.08 * s, 6)
}

function cross(g, h, bars = 2) {
  g.set(MAT.GOLD)
  const t = max(0.085, h * 0.042)
  const arm = (y, w, a = 0) => {
    g.push(trs([0, y, 0], 0, 1, 0, a))
    g.cyl([-w / 2, 0, 0], [w / 2, 0, 0], t * 0.55, t * 0.55, 8, {
      caps: false,
    })
    for (const s of [1, -1])
      ball(g, [(s * w) / 2, 0, 0], t * 1.05, undefined, 6, 4)
    g.pop()
  }
  ball(g, [0, 0.02, 0], h * 0.075, undefined, 10, 6)
  g.cyl([0, 0, 0], [0, h, 0], t * 0.6, t * 0.5, 8, { caps: false })
  ball(g, [0, h, 0], t * 1.05, undefined, 6, 4)
  arm(h * 0.66, h * 0.46)
  if (bars > 2) {
    arm(h * 0.83, h * 0.22)
    arm(h * 0.36, h * 0.28, -0.36)
  }
  for (const s of [1, -1])
    g.push(trs([0, h * 0.66, 0], 0, 1, 0, (s * PI) / 4))
      .box([0, 0, 0], [h * 0.23, t * 0.5, t * 0.5])
      .pop()
}

function cupola(g, y0, y1, r, y2, R, seed) {
  g.set(MAT.PLANK)
  skin(g, ngon(8, r), [
    [0, y0],
    [0, y1, 0.5],
  ])
  g.set(MAT.SHINGLE)
  const H = y2 - y1
  const prof = [
    [0.42, -0.06],
    [0.74, -0.05],
    [0.72, 0.01],
    [0.62, 0.05],
    [0.8, 0.11],
    [0.96, 0.19],
    [1, 0.27],
    [0.95, 0.36],
    [0.8, 0.46],
    [0.6, 0.56],
    [0.41, 0.66],
    [0.27, 0.76],
    [0.17, 0.87],
    [0.1, 1],
  ]
  loft(
    g,
    prof.map(([a, b]) => [y1 + b * H, a * R]),
    14
  )
  const k = g.count - prof.length * 14
  for (let i = k; i < g.count; i++) {
    const n = [g.n[i * 3], g.n[i * 3 + 1], g.n[i * 3 + 2]]
    const w =
      -n[0] * 0.6 +
      n[2] * 0.3 +
      n[1] * 0.75 +
      (noise2(g.p[i * 3 + 1] * 1.7 + seed * 9, n[0] * 1.5 + seed) - 0.5) * 0.5
    g.a[i * 4 + 2] = 255 * smoothstep(0.05, 0.6, w)
  }
}

function tier(
  g,
  sides,
  wall,
  y0,
  y1,
  e,
  n,
  seed,
  { t = 0.31, ends = false } = {}
) {
  if (y1 > y0) {
    g.set(MAT.LOG)
    logWall(g, ngon(sides, wall), y0, y1, {
      d: ends ? 0.28 : 0.24,
      ends,
      top: 0.45,
    })
  }
  const D = e[0] - n[0]
  const H = n[1] - e[1]
  const eave = ngon(sides, e[0])
  const prof = [
    [0, 0],
    [0.22, 0.13],
    [0.5, 0.36],
    [0.78, 0.68],
    [1, 1],
  ].map(([a, b]) => [-a * D, e[1] + b * H])
  g.set(MAT.SHINGLE)
  skin(g, eave, [
    [-0.02, e[1] - 0.1],
    ...prof.map(([a, b], i) => [a, b, 1 - 0.12 * i]),
  ])
  g.set(MAT.PLANK)
  skin(g, eave, [
    [-(e[0] - wall), e[1] + 0.05, 0.2],
    [-0.02, e[1] - 0.1, 0.55],
  ])
  const V = eave.length
  eave.forEach((a, k) => {
    const b = eave[(k + 1) % V]
    const N = edgeN(a, b)
    const l = hypot(b[0] - a[0], b[1] - a[1])
    const c = max(2, round(l / 0.55))
    for (let i = 0; i < c; i++) {
      const u = (i + 0.5) / c
      const x = lerp(a[0], b[0], u)
      const z = lerp(a[1], b[1], u)
      g.push(
        trs(
          [x - N[0] * 0.16, e[1] - 0.12, z - N[1] * 0.16],
          Math.atan2(N[0], N[1])
        )
      )
        .box([0, 0, 0], [0.09, 0.09, 0.26], 0, { ao: 150 })
        .pop()
    }
  })
  snowRoof(g, eave, prof, {
    t,
    seed,
    step: sides === 4 ? 0.32 : 0.25,
    soft: min(0.5, e[0] * 0.24),
    rows: 4,
  })
}

function bracket(g, x, z, n, y, reach) {
  g.set(MAT.LOG)
  ;[0.42, 0.7, 0.96].forEach((k, i) => {
    const l = reach * k
    const Y = y + i * 0.21
    g.cyl(
      [x - n[0] * 0.1, Y, z - n[1] * 0.1],
      [x + n[0] * l, Y, z + n[1] * l],
      0.105,
      0.095,
      6,
      { o: { ao: 170 - i * 25 } }
    )
  })
}

const NAVE = 2.7
const SIDE = { w: 2.0, x0: -4.65, x1: 4.55 }

function buildChurch(g) {
  const W = SIDE.w
  const L = SIDE.x0 - W
  const R = SIDE.x1 + W
  const N = NAVE
  const plan = [
    [N, N],
    [N, W],
    [R, W],
    [R, -W],
    [N, -W],
    [N, -N],
    [-N, -N],
    [-N, -W],
    [L, -W],
    [L, W],
    [-N, W],
    [-N, N],
  ]
  g.set(MAT.STONE)
  skin(g, grow(plan, 0.1), [
    [0.1, -1.2, 0.8],
    [0.06, 0.34, 1],
    [-0.2, 0.42, 0.6],
  ])
  g.set(MAT.LOG)
  logWall(g, plan, 0.38, 3.75, { d: 0.29, ends: true, top: 0.35 })
  logWall(g, ngon(4, N), 3.6, 5.75, { d: 0.28, ends: true, top: 0.5 })
  for (const x of [SIDE.x0, SIDE.x1])
    logWall(g, ngon(4, W, x), 3.6, 4.95, { d: 0.27, ends: true, top: 0.5 })
  const reach = 1.62
  const eave = grow(plan, reach)
  const prof = [
    [0, 2.62],
    [-0.42, 2.8],
    [-0.95, 3.18],
    [-1.45, 3.68],
    [-reach - 0.02, 3.88],
  ]
  g.set(MAT.SHINGLE)
  skin(g, eave, [
    [-0.02, 2.5],
    ...prof.map(([a, b], i) => [a, b, 1 - 0.08 * i]),
  ])
  g.set(MAT.PLANK)
  skin(g, eave, [
    [-reach, 3.62, 0.18],
    [-0.02, 2.5, 0.6],
  ])
  snowRoof(g, eave, prof, { t: 0.38, seed: 3, step: 0.32, soft: 0.6, rows: 5 })
  plan.forEach((a, k) => {
    const b = plan[(k + 1) % 12]
    const n = edgeN(a, b)
    const l = hypot(b[0] - a[0], b[1] - a[1])
    const c = max(1, round(l / 1.45))
    if (l < 1) return
    for (let i = 0; i <= c; i++) {
      const u = clamp(i / c, 0.03, 0.97)
      const x = lerp(a[0], b[0], u)
      const z = lerp(a[1], b[1], u)
      if (n[1] > 0.5 && abs(x) < 1.6) continue
      bracket(g, x, z, n, 2.32, reach)
    }
  })
  const dome = (x, s, seed) => {
    g.push(trs([x, 0, 0], 0, [s, 1, s]))
    tier(g, 4, W, 0, 0, [2.42, 4.85], [1.34, 6.42], seed)
    tier(g, 8, 1.27, 6.25, 7.4, [1.74, 7.27], [0.78, 8.55], seed + 1, {
      t: 0.26,
    })
    tier(g, 8, 0.7, 8.45, 9.15, [1.02, 9.02], [0.4, 9.85], seed + 2, { t: 0.2 })
    cupola(g, 9.7, 10.44, 0.32, 12.1, 0.68, seed)
    g.pop()
    g.push(trs([x, 12.0, 0]))
    cross(g, 1.8)
    g.pop()
  }
  dome(SIDE.x0, 1, 11)
  dome(SIDE.x1, 0.97, 21)
  tier(g, 4, N, 0, 0, [3.34, 5.6], [1.95, 7.5], 31, { t: 0.36 })
  tier(g, 8, 1.86, 7.3, 8.75, [2.42, 8.6], [1.28, 10.2], 32, { t: 0.3 })
  tier(g, 8, 1.18, 10.05, 11.0, [1.66, 10.88], [0.8, 12.2], 33, { t: 0.25 })
  tier(g, 8, 0.72, 12.1, 12.85, [1.06, 12.72], [0.42, 13.65], 34, { t: 0.2 })
  cupola(g, 13.5, 14.35, 0.36, 16.4, 0.85, 35)
  g.push(trs([0, 16.3, 0]))
  cross(g, 2.6, 3)
  g.pop()
  let id = 3
  const win = (x, y, z, yaw, w, h, o) => {
    g.push(trs([x, y, z], yaw))
    archWindow(g, w, h, { aux: (id += 37) % 256, ...o })
    g.pop()
  }
  for (const s of [1, -1]) {
    win(s * 1.45, 4.15, N + 0.06, 0, 0.5, 1.05)
    win(s * 2.13, 1.25, N + 0.06, 0, 0.42, 0.95)
  }
  win(0, 4.05, N + 0.06, 0, 0.62, 1.3)
  for (const x of [SIDE.x0 - 0.1, SIDE.x1 + 0.1]) {
    win(x + (x < 0 ? -0.35 : 0.35), 1.2, W + 0.06, 0, 0.5, 1.05)
    win(x, 3.98, W + 0.06, 0, 0.42, 0.66, { bars: 1 })
  }
  win(L - 0.06, 1.25, 0, -PI / 2, 0.5, 1.05)
  win(R + 0.06, 1.25, 0, PI / 2, 0.5, 1.05)
  for (const k of [-3, -2, -1, 0, 1]) {
    const a = -PI / 2 - (k * PI) / 4 - PI / 4
    const c = cos(a)
    const s = -sin(a)
    win(c * 1.92, 7.84, s * 1.92, Math.atan2(c, s), 0.34, 0.66, {
      bars: 1,
      f: 0.06,
      snow: 0.06,
    })
  }
  for (const x of [SIDE.x0, SIDE.x1])
    win(x, 6.68, 1.31, 0, 0.27, 0.52, { bars: 1, f: 0.05, snow: 0.05 })
  porch(g, N)
  drift(g, grow(plan, 0.2), 1.5, 0.5, 5)
}

function porch(g, N) {
  g.set(MAT.STONE)
    .box([0, 0.02, N + 1.15], [3.1, 0.5, 2.5], 0.05, { snow: 60 })
    .box([0, -0.08, N + 2.65], [2.5, 0.4, 0.7], 0.05, { snow: 150 })
  g.set(MAT.PLANK)
  for (const s of [1, -1])
    g.box([s * 0.93, 1.3, N + 0.12], [0.2, 2.1, 0.28], 0.03)
  g.box([0, 2.34, N + 0.13], [2.2, 0.2, 0.32], 0.03)
  for (let i = 0; i < 8; i++)
    g.box([(i - 3.5) * 0.208, 1.26, N + 0.09], [0.19, 1.98, 0.08], 0.015, {
      ao: 210 + (i % 3) * 20,
    })
  g.set(MAT.IRON)
  for (const s of [1, -1]) {
    for (const y of [0.75, 1.75])
      g.box([s * 0.48, y, N + 0.14], [0.62, 0.055, 0.03])
    ball(g, [s * 0.09, 1.25, N + 0.16], 0.05, undefined, 6, 4)
  }
  g.push(trs([0, 2.46, N + 0.06]))
  archWindow(g, 1.3, 0.66, { aux: 90, bars: 0, snow: 0 })
  g.set(MAT.PLANK)
  for (const a of [-0.9, -0.3, 0.3, 0.9])
    g.push(trs([0, 0, 0.05], 0, 1, 0, a))
      .box([0, 0.32, 0], [0.04, 0.64, 0.03])
      .pop()
  g.pop()
  const z = N + 2.25
  const x = 1.42
  g.set(MAT.LOG)
  for (const s of [1, -1]) {
    g.push(trs([s * x, 0, z]))
    g.lathe(
      [
        [0.13, 0.2],
        [0.13, 0.7],
        [0.09, 0.78],
        [0.13, 0.9],
        [0.14, 1.3],
        [0.1, 1.7],
        [0.08, 1.78],
        [0.13, 1.9],
        [0.13, 2.75],
      ],
      9
    )
    g.pop()
    g.box([s * x, 2.72, N + 1.1], [0.2, 0.2, 2.6], 0.03)
    g.push(trs([s * (x - 0.32), 2.36, z], 0, 1, 0, s * -0.75))
      .box([0, 0, 0], [0.1, 0.85, 0.1], 0.02)
      .pop()
  }
  g.box([0, 2.72, z], [2 * x + 0.5, 0.2, 0.2], 0.04)
  g.set(MAT.PLANK)
  for (let i = -4; i <= 4; i++) {
    const X = i * 0.3
    const h = 1.28 * (1 - abs(X) / 1.72)
    g.box([X, 2.82 + h / 2, z + 0.02], [0.28, h, 0.05], 0.01, { ao: 200 })
  }
  g.push(trs([0, 3.02, z + 0.06]))
  archWindow(g, 0.3, 0.42, { aux: 200, bars: 1, f: 0.06, snow: 0 })
  g.pop()
  gable(g, {
    z0: N + 0.4,
    z1: z + 0.42,
    w: 1.95,
    y0: 2.72,
    y1: 4.28,
    t: 0.32,
    seed: 4,
  })
  g.push(trs([0, 2.62, z + 0.05]))
  lantern(g, 0.42, 141)
  g.pop()
}

function drift(g, poly, reach, h, seed) {
  const ring = softRing(poly, 0.4, 0.8)
  const P = [0, 1, 2, 3, 4, 5].map(r =>
    ring.map(({ a, m }) => {
      const u = 1 - r / 5
      const k = 0.55 + 0.9 * noise2(a[0] * 0.7 + seed, a[1] * 0.7)
      const d = reach * u * (0.7 + 0.5 * k)
      const x = a[0] + m[0] * d
      const z = a[1] + m[1] * d
      return [
        x,
        min(ground(x, z), 0.05) - 0.06 * u + h * k * (1 - u) ** 1.7 + 0.03,
        z,
      ]
    })
  )
  g.set(MAT.SNOW)
  sheet(g, P, { wrap: true, o: r => ({ ao: 255 - r * 14 }) })
}

const TOWER = { x: -11.7, z: -1.4, w: 1.42 }
TOWER.y = ground(TOWER.x, TOWER.z) + 0.35

function buildTower(g) {
  const { x, y, z, w } = TOWER
  g.push(trs([x, y, z]))
  g.set(MAT.STONE)
  skin(g, ngon(4, w), [
    [0.32, -3.2, 0.8],
    [0.2, 0.12],
    [-0.1, 0.24, 0.6],
  ])
  g.set(MAT.LOG)
  logWall(g, ngon(4, w), 0.2, 3.1, { d: 0.28, ends: true, top: 0.4 })
  const eave = ngon(4, w + 0.72)
  const prof = [
    [0, 2.86],
    [-0.3, 3.0],
    [-0.74, 3.5],
  ]
  g.set(MAT.SHINGLE)
  skin(g, eave, [[-0.02, 2.76], ...prof])
  g.set(MAT.PLANK)
  skin(g, eave, [
    [-0.72, 3.1, 0.25],
    [-0.02, 2.76, 0.6],
  ])
  snowRoof(g, eave, prof, { t: 0.27, seed: 41, step: 0.22, soft: 0.4, rows: 4 })
  g.set(MAT.PLANK).box([0, 3.42, 0], [2 * w, 0.14, 2 * w])
  const q = w - 0.1
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    g.set(MAT.LOG).box([a * q, 4.6, b * q], [0.2, 2.4, 0.2], 0.03)
  for (const k of [0, 1, 2, 3]) {
    g.push(trs([0, 0, 0], (k * PI) / 2))
    g.set(MAT.LOG)
    for (const s of [1, -1])
      g.push(trs([s * (q - 0.3), 5.4, q], 0, 1, 0, s * -0.8))
        .box([0, 0, 0], [0.1, 0.84, 0.1], 0.01)
        .pop()
    g.box([0, 4.18, q], [2 * q, 0.11, 0.16], 0.02)
    g.box([0, 5.72, q], [2 * q + 0.3, 0.18, 0.2], 0.03)
    g.set(MAT.PLANK)
    for (let i = -5; i <= 5; i++)
      g.box([i * 0.225, 3.82, q], [0.19, 0.66, 0.05], 0, {
        ao: 200 + abs(i % 2) * 40,
      })
    loaf(g, [-q, 4.23, q], [q, 4.23, q], 0.22, 0.12, 50 + k, 0.25)
    g.pop()
  }
  tier(g, 4, w, 0, 0, [2.05, 5.8], [0.84, 7.35], 42, { t: 0.31 })
  tier(g, 8, 0.78, 7.25, 7.85, [1.12, 7.75], [0.4, 8.6], 43, { t: 0.2 })
  cupola(g, 8.45, 9.05, 0.3, 10.35, 0.58, 44)
  g.push(trs([0, 10.3, 0]))
  cross(g, 1.5)
  g.pop()
  g.push(trs([-0.4, 5.66, 0.95]))
  lantern(g, 0.42, 60)
  g.pop()
  g.push(trs([0, 1.45, w + 0.06]))
  archWindow(g, 0.42, 0.8, { aux: 77 })
  g.pop()
  g.pop()
  drift(g, ngon(4, w + 0.2, x, z), 1.3, 0.75, 9)
}

const BELLS = [
  { x: 0.05, z: 0, r: 0.5, w: 1 },
  { x: -0.84, z: 0.3, r: 0.31, w: 1.32 },
  { x: 0.86, z: 0.3, r: 0.27, w: 1.45 },
]

function buildBells() {
  const g = new Geo()
  const range = []
  for (const { r } of BELLS) {
    const from = g.count
    const h = r * 1.75
    g.set(MAT.LOG).box([0, 0.02, 0], [0.16, 0.16, r * 1.5], 0.02)
    g.set(MAT.IRON).lathe(
      [
        [0.9, -1],
        [1, -1],
        [0.96, -0.9],
        [0.82, -0.72],
        [0.68, -0.45],
        [0.6, -0.2],
        [0.52, -0.06],
        [0.3, 0],
        [0.01, 0.01],
      ].map(([a, b]) => [a * r, b * h - 0.12]),
      16
    )
    g.cyl([0, -0.14, 0], [0, 0.02, 0], r * 0.16, r * 0.16, 6)
    g.set(MAT.IRON).cyl([0, -h * 0.5, 0], [0, -h * 1.08, 0], 0.02, 0.025, 5)
    ball(g, [0, -h * 1.08 - 0.1, 0], r * 0.17, undefined, 7, 5)
    range.push([from, g.count])
  }
  return { g, range }
}

const mound = (g, seed) =>
  sheet(
    g,
    [
      [0, 1],
      [0.35, 0.82],
      [0.7, 0.58],
      [0.92, 0.3],
      [1, 0],
    ].map(([h, r]) =>
      Array.from({ length: 14 }, (_, i) => {
        const t = (i / 14) * TAU
        const k = 0.8 + 0.5 * noise2(cos(t) * 1.4 + seed * 5, sin(t) * 1.4 + 9)
        return [
          cos(t) * r * 0.85 * k,
          h * 0.26 + (1 - h) * -0.05,
          -sin(t) * r * 1.2 * k,
        ]
      })
    ),
    { wrap: true }
  )

const GATE = [-0.2, 12.2]

function buildYard(g) {
  const lines = [
    [
      [1.35, 12.1],
      [5.6, 11.1],
      [9.3, 7.5],
      [10.9, 3],
      [10.6, -1.4],
      [8.9, -4.5],
      [5.4, -7.9],
      [-0.6, -8.7],
      [-6.6, -8],
      [-10.2, -5.4],
      [-11.6, -3.1],
    ],
    [
      [-11.9, 0.4],
      [-11.2, 4],
      [-9.3, 7.4],
      [-6.4, 10.2],
      [-1.75, 12.1],
    ],
  ]
  let seed = 60
  for (const line of lines) {
    const pts = []
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]]
      const n = max(1, round(hypot(b[0] - a[0], b[1] - a[1]) / 2))
      for (let k = 0; k < n; k++)
        pts.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)])
    }
    pts.push(line[line.length - 1])
    const P = pts.map(([x, z]) => [x, ground(x, z), z])
    P.forEach((p, i) => {
      const lean = (noise2(i * 5.3, seed) - 0.5) * 0.1
      const top = [p[0] + lean, p[1] + 1.2, p[2] + lean]
      g.set(MAT.LOG).cyl([p[0], p[1] - 0.4, p[2]], top, 0.085, 0.075, 6)
      g.set(MAT.SNOW).push(trs([top[0], top[1] - 0.03, top[2]]))
      loft(
        g,
        [
          [0, 0.13],
          [0.1, 0.12],
          [0.18, 0.001],
        ],
        6
      )
      g.pop()
      if (i === P.length - 1) return
      const q = P[i + 1]
      const at = (a, h) => [a[0], a[1] + h, a[2]]
      g.set(MAT.LOG)
      for (const h of [0.38, 0.68, 0.98])
        g.cyl(
          at(p, h + (noise2(i, h * 40) - 0.5) * 0.06),
          at(q, h + (noise2(i + 9, h * 40) - 0.5) * 0.06),
          0.055,
          0.05,
          5,
          { caps: false }
        )
      loaf(g, at(p, 1.02), at(q, 1.02), 0.2, 0.15, (seed += 1.7), 0.5)
    })
  }
  const [gx, gz] = GATE
  const gy = ground(gx, gz)
  g.push(trs([gx, gy, gz]))
  g.set(MAT.LOG)
  for (const s of [1, -1]) {
    for (const z of [0.42, -0.42])
      g.box([s * 1.15, 0.85, z], [0.17, 3.0, 0.17], 0.03)
    g.box([s * 1.15, 2.3, 0], [0.16, 0.16, 1.5], 0.02)
    g.push(trs([s * 0.86, 2.02, 0], 0, 1, 0, s * -0.8))
      .box([0, 0, 0], [0.1, 0.78, 0.1], 0.01)
      .pop()
    g.push(trs([s * 1.02, 0.92, -0.15], s * -1.25 + (s < 0 ? PI : 0)))
    g.set(MAT.PLANK)
    for (let i = 0; i < 5; i++)
      g.box([-0.12 - i * 0.19, 0, 0], [0.13, 1.1 - 0.06 * abs(i - 2), 0.035])
    g.box([-0.5, 0.28, 0.03], [0.95, 0.09, 0.05]).box(
      [-0.5, -0.28, 0.03],
      [0.95, 0.09, 0.05]
    )
    g.pop()
    g.set(MAT.LOG)
  }
  g.box([0, 2.4, 0.42], [2.9, 0.15, 0.15], 0.02).box(
    [0, 2.4, -0.42],
    [2.9, 0.15, 0.15],
    0.02
  )
  g.push(trs([0, 0, 0], PI / 2))
  gable(g, {
    z0: -1.72,
    z1: 1.72,
    w: 1.02,
    y0: 2.42,
    y1: 3.2,
    t: 0.28,
    seed: 7,
  })
  g.pop()
  g.push(trs([0, 3.3, 0]))
  g.set(MAT.LOG)
    .box([0, 0.3, 0], [0.07, 0.75, 0.07])
    .box([0, 0.42, 0], [0.42, 0.07, 0.07])
  g.pop()
  g.pop()
  const r = rng(77)
  for (const [x, z, h, roof] of [
    [5.6, 6.4, 1.7, 1],
    [7.4, 5.2, 1.35, 0],
    [6.9, 7.6, 1.5, 0],
    [-5.4, 6.9, 1.6, 1],
    [-7.5, 5.6, 1.3, 0],
    [-4.1, 8.6, 1.4, 0],
    [8.8, 2.9, 1.5, 1],
  ]) {
    const y = ground(x, z)
    g.push(
      trs(
        [x, y, z],
        r.range(-0.35, 0.35),
        1,
        r.range(-0.07, 0.07),
        r.range(-0.11, 0.11)
      )
    )
    g.set(MAT.LOG)
      .box([0, h / 2 - 0.2, 0], [0.13, h + 0.4, 0.11], 0.015)
      .box([0, h * 0.68, 0], [h * 0.6, 0.12, 0.1], 0.015)
    if (!roof) g.box([0, h * 0.36, 0], [h * 0.34, 0.09, 0.08], 0.01)
    const a = h * 0.3
    loaf(
      g,
      [-a, h * 0.68 + 0.06, 0],
      [a, h * 0.68 + 0.06, 0],
      0.16,
      0.12,
      h * 7,
      0.14
    )
    if (roof) {
      g.set(MAT.PLANK)
      for (const s of [1, -1]) {
        const A = [s * (a + 0.12), h * 0.74, 0]
        const B = [0, h + 0.14, 0]
        const m = v3.lerp(A, B, 0.5)
        const l = v3.len(v3.sub(B, A))
        g.push(trs(m, 0, 1, 0, s * -Math.atan2(B[1] - A[1], a + 0.12)))
          .box([0, 0, 0], [l, 0.04, 0.24])
          .pop()
        loaf(g, s > 0 ? B : A, s > 0 ? A : B, 0.27, 0.12, h * 3 + s, 0.16)
      }
    } else {
      g.set(MAT.SNOW).push(trs([0, h - 0.02, 0]))
      loft(
        g,
        [
          [0, 0.09],
          [0.05, 0.11],
          [0.12, 0.05],
          [0.14, 0.001],
        ],
        7
      )
      g.pop()
    }
    g.pop()
    g.set(MAT.SNOW).push(trs([x, y - 0.12, z + 0.5]))
    mound(g, x)
    g.pop()
  }
}

const EYES = [-16, 16].flatMap(x =>
  [1, -1].flatMap(m =>
    [
      [4, 22],
      [17, 22],
      [17, 64],
      [4, 64],
      [31, 98],
    ].map(([y, z]) => [x, y * m, z])
  )
)

function addStatic(scene, g, at, label) {
  const mesh = g.build()
  const { p, n, i: I } = g
  const eyes = EYES.map(([x, y, z]) => {
    const dx = x - at.x
    const dz = z - at.z
    return [dx * CY - dz * SY, y - at.y, dx * SY + dz * CY]
  })
  const keep = []
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3
    const b = I[k + 1] * 3
    const c = I[k + 2] * 3
    const ux = p[b] - p[a]
    const uy = p[b + 1] - p[a + 1]
    const uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a]
    const vy = p[c + 1] - p[a + 1]
    const vz = p[c + 2] - p[a + 2]
    let x = uy * vz - uz * vy
    let y = uz * vx - ux * vz
    let z = ux * vy - uy * vx
    if (x * n[a] + y * n[a + 1] + z * n[a + 2] < 0) {
      x = -x
      y = -y
      z = -z
    }
    if (
      eyes.some(
        e =>
          x * (e[0] - p[a]) + y * (e[1] - p[a + 1]) + z * (e[2] - p[a + 2]) > 0
      )
    )
      keep.push([k, p[a + 2] + p[b + 2] + p[c + 2]])
  }
  keep.sort((a, b) => b[1] - a[1])
  const indices = new Uint32Array(keep.length * 3)
  keep.forEach(([k], q) => {
    for (let d = 0; d < 3; d++) indices[q * 3 + d] = I[k + d]
  })
  scene.add({ ...mesh, indices, indexCount: indices.length }, [at], {
    views: 'mr',
    label,
  })
  scene.add(mesh, [at], { views: 'st', label: label + ' shadow' })
}

function liveMesh(scene, mesh, instances, opts) {
  const carrier = scene.add(
    {
      vertices: new ArrayBuffer(20),
      indices: new Uint32Array(3),
      indexCount: 0,
    },
    Array.from({ length: Math.ceil(mesh.vertices.byteLength / 32) }, () => ({
      x: 0,
      y: 0,
      z: 0,
    })),
    { views: '', label: opts.label + ' vertices' }
  )
  new Uint8Array(carrier.data.buffer).set(new Uint8Array(mesh.vertices))
  carrier.update()
  const item = scene.add(mesh, instances, opts)
  item.vb.destroy()
  item.vb = carrier.ib
  return {
    item,
    pos: carrier.data,
    nor: new Int8Array(carrier.data.buffer),
    flush: carrier.update,
  }
}

function pose(live, g, from, to, m, bend) {
  const { p, n } = g
  const f = live.pos
  const s = live.nor
  for (let i = from; i < to; i++) {
    const j = i * 3
    const k = i * 5
    const x = p[j]
    const y = p[j + 1]
    const z = bend ? bend(x, y, p[j + 2]) : p[j + 2]
    const a = n[j]
    const b = n[j + 1]
    const c = n[j + 2]
    const q = i * 20 + 12
    f[k] = m[0] * x + m[4] * y + m[8] * z + m[12]
    f[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
    f[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
    s[q] = (m[0] * a + m[4] * b + m[8] * c) * 127
    s[q + 1] = (m[1] * a + m[5] * b + m[9] * c) * 127
    s[q + 2] = (m[2] * a + m[6] * b + m[10] * c) * 127
  }
}

export function addChurch(scene) {
  const g = new Geo()
  const t = new Geo()
  const at = { x: CHURCH.x, y: CHURCH.y, z: CHURCH.z, yaw: CHURCH.yaw, id: 7 }
  buildChurch(g)
  buildTower(t)
  buildYard(t)
  addStatic(scene, g, at, 'church')
  addStatic(scene, t, at, 'belltower and yard')
  const { g: bg, range } = buildBells()
  const [bx, bz] = yard(TOWER.x, TOWER.z)
  const bells = liveMesh(
    scene,
    bg.build(),
    [{ ...at, x: bx, y: CHURCH.y + TOWER.y + 5.55, z: bz }],
    { views: 'mr', label: 'bells' }
  )
  const [lx, lz] = yard(0, 6.4)
  const [cx, cz] = yard(0, 0)
  const church = {
    lamp: { pos: [lx, CHURCH.y + 2.3, lz], radius: 17 },
    crossTop: [cx, CHURCH.y + 18.9, cz],
    amount: 0,
    swing(state, amount) {
      church.amount = amount
      BELLS.forEach((b, i) => {
        const a = 0.62 * amount * sin(state.time * TAU * 0.46 * b.w + i * 1.9)
        pose(
          bells,
          bg,
          range[i][0],
          range[i][1],
          trs([b.x, 0, b.z], 0, 1, 0, a)
        )
      })
      bells.flush()
    },
  }
  church.swing({ time: 0 }, 0)
  return church
}

const STEP = 0.2

function buildTour() {
  const Y = (x, z) => ({ p: yard(x, z), lane: 0 })
  const W = (x, z, lane = 0.5) => ({ p: [x, z], lane })
  const D = i => ({ door: i, p: out(HUTS[i], 7.6) })
  const sq = W(TREE.x - 1, TREE.z + 7.5, 0.8)
  const nodes = [
    Y(-3.2, -5.9),
    Y(-6.8, -5.4),
    Y(-8.9, -3),
    Y(-8.7, 2.2),
    Y(-6.4, 5.6),
    Y(-1.4, 7.6),
    Y(-0.2, 10.2),
    Y(-0.2, 13),
    W(-24, -34, 0.3),
    W(-24.5, -22),
    W(-22, -9.5),
    D(2),
    W(-22, -9.5),
    W(-11, -9),
    sq,
    W(-9, 3.4),
    D(0),
    W(-9, 3.4),
    sq,
    W(10, 1.6),
    D(1),
    W(10, 1.6),
    sq,
    W(13, -10),
    W(24, -11.5),
    D(3),
    W(24, -11.5),
    W(13, -10),
    W(12, -19),
    D(5),
    W(12, -19),
    W(8, -30),
    D(6),
    W(8, -30),
    W(11, -19),
    W(11, -11),
    sq,
    W(-6.5, -11),
    W(-7.5, -17),
    D(4),
    W(-7.5, -17),
    W(-6.8, -11.5),
    W(-11, -9),
    W(-22, -9.5),
    W(-24.5, -22),
    W(-24, -34, 0.3),
    Y(-0.2, 13),
    Y(-0.2, 10.2),
    Y(-1.4, 7.6),
    Y(-6.4, 5.6),
    Y(-8.7, 2.2),
    Y(-8.9, -3),
    Y(-6.8, -6.4),
    Y(-3.4, -7.4),
    Y(-1.4, -6.7),
  ]
  let pts = []
  const N = nodes.length
  const doors = []
  nodes.forEach((n, i) => {
    if (n.door !== undefined) {
      const h = HUTS[n.door]
      const f = [sin(h.yaw), cos(h.yaw)]
      const r = [f[1], -f[0]]
      const q = (o, s) => [h.x + f[0] * o + r[0] * s, h.z + f[1] * o + r[1] * s]
      pts.push(q(8, 0.8), q(7, 0.75), q(6.5, 0), q(7, -0.75), q(8, -0.8))
      doors.push({ i: n.door, p: q(6.7, 0) })
      return
    }
    const a = nodes[(i + N - 1) % N].p
    const b = nodes[(i + 1) % N].p
    const p = n.p
    const u = v3.norm([p[0] - a[0], 0, p[1] - a[1]])
    const v = v3.norm([b[0] - p[0], 0, b[1] - p[1]])
    const m = [-(u[2] + v[2]), u[0] + v[0]]
    const k = n.lane / max(0.8, hypot(...m))
    pts.push([p[0] + m[0] * k, p[1] + m[1] * k])
  })
  for (let k = 0; k < 4; k++)
    pts = pts.flatMap((p, i) => {
      const q = pts[(i + 1) % pts.length]
      return [
        [p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25],
        [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75],
      ]
    })
  const even = []
  let rest = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    const l = hypot(q[0] - p[0], q[1] - p[1])
    let s = rest
    for (; s < l; s += STEP)
      even.push([lerp(p[0], q[0], s / l), lerp(p[1], q[1], s / l)])
    rest = s - l
  })
  let from = 0
  const stops = doors.map(d => {
    let best = 1e9
    let k = 0
    for (let j = from; j < even.length; j++) {
      const e = hypot(even[j][0] - d.p[0], even[j][1] - d.p[1])
      if (e < best) {
        best = e
        k = j
      }
      if (best < 1 && e > best + 3) break
    }
    from = k
    return { s: k * STEP, hut: HUTS[d.i] }
  })
  return { pts: even, length: even.length * STEP, stops }
}

const out = (h, d) => [h.x + sin(h.yaw) * d, h.z + cos(h.yaw) * d]

const COATING = [
  [0.5, 0.2, 0.18, 0, 0.2],
  [0.36, 0.295, 0.255, 0, 0.5],
  [0.42, 0.292, 0.252],
  [0.6, 0.268, 0.23],
  [0.8, 0.238, 0.203],
  [0.96, 0.21, 0.175, 0, 0.8],
  [1.02, 0.2, 0.165, 0, 0.7],
  [1.12, 0.215, 0.175, 0.005],
  [1.28, 0.232, 0.18, 0.005],
  [1.39, 0.212, 0.155],
  [1.455, 0.155, 0.12],
  [1.52, 0.085, 0.085],
]

const FUR = { brown: 4, red: 17, wool: 28 }

function buildWalker(role) {
  const g = new Geo()
  const parts = []
  const part = (kind, f, pivot = [0, 0, 0]) => {
    const from = g.count
    f()
    parts.push({ kind, from, to: g.count, pivot })
  }
  const woman = role === 'lantern'
  const child = role === 'child'
  const goat = role === 'goat'
  const coat = {
    star: FUR.brown,
    lantern: FUR.red,
    drum: FUR.wool,
    goat: FUR.brown,
    sack: FUR.brown,
    child: FUR.wool,
  }[role]
  const trim = coat === FUR.wool ? FUR.brown : FUR.wool
  const cloth = (aux, ao = 255) => g.set(MAT.COAT, { aux, ao })
  const sleeve = (a, b, c, hand = true) => {
    cloth(coat)
    g.cyl(a, b, 0.085, 0.075, 6, { caps: false })
    ball(g, b, 0.076, undefined, 6, 4)
    g.cyl(b, v3.lerp(b, c, 0.8), 0.075, 0.07, 6, { caps: false })
    cloth(trim)
    g.cyl(v3.lerp(b, c, 0.74), v3.lerp(b, c, 0.92), 0.085, 0.085, 6)
    if (hand) {
      g.set(woman || child ? MAT.PAINT_RED : MAT.BARK)
      ball(g, c, 0.055, [1, 1.2, 1], 6, 4)
    }
  }
  part('body', () => {
    cloth(coat)
    loft(g, COATING, 14, { wave: 0.06 })
    cloth(trim)
    loft(
      g,
      [
        [0.345, 0.3, 0.26, 0, 0.6],
        [0.36, 0.318, 0.276],
        [0.43, 0.315, 0.273],
        [0.45, 0.293, 0.252],
      ],
      14,
      { wave: 0.06 }
    )
    sheet(
      g,
      COATING.slice(2, 10).map(([y, , rz]) =>
        [-0.045, 0.005, 0.055].map(x => [
          x + 0.02,
          y,
          rz * (1 + 0.06 * cos(1.5 * PI * 4 + y * 2) * (y < 1 ? 1 : 0)) +
            (x === 0.005 ? 0.016 : 0.004),
        ])
      )
    )
    if (!child)
      loft(
        g,
        [
          [1.4, 0.13, 0.12, -0.01, 0.6],
          [1.43, 0.19, 0.17, -0.01],
          [1.5, 0.18, 0.165, -0.015],
          [1.55, 0.12, 0.12, -0.01, 0.6],
        ],
        9
      )
    g.set(
      role === 'star' || role === 'drum' || goat
        ? MAT.PAINT_RED
        : MAT.PAINT_BLUE
    )
    loft(
      g,
      [
        [0.97, 0.232, 0.192],
        [1.045, 0.225, 0.187],
        [1.05, 0.21, 0.17],
      ],
      12
    )
    g.box([0.17, 0.82, 0.17], [0.06, 0.32, 0.03], 0.01)
    if (goat) {
      cloth(FUR.brown)
      loft(
        g,
        [
          [1.36, 0.2, 0.17, 0.02],
          [1.5, 0.19, 0.19, 0.05],
          [1.62, 0.16, 0.18, 0.08],
          [1.72, 0.1, 0.12, 0.08],
          [1.76, 0.001, 0.001, 0.08],
        ],
        12
      )
      return
    }
    g.set(MAT.SKIN)
    ball(g, [0, 1.63, 0.012], 0.1, [0.92, 1.2, 1], 8, 5)
    if (woman || child) {
      g.set(woman ? MAT.PAINT_RED : MAT.PAINT_BLUE)
      loft(
        g,
        [
          [1.42, 0.2, 0.17, -0.01],
          [1.5, 0.15, 0.14, -0.015],
          [1.58, 0.122, 0.13, -0.035],
          [1.68, 0.122, 0.128, -0.03],
          [1.75, 0.1, 0.108, -0.02],
          [1.805, 0.001, 0.001, -0.015],
        ],
        10
      )
      g.push(trs([0, 1.45, -0.16], 0, 1, 0.25))
        .tri([0.13, 0.05, 0], [-0.13, 0.05, 0], [0, -0.24, -0.02])
        .pop()
      if (child) {
        cloth(FUR.wool)
        ball(g, [0, 1.83, -0.015], 0.05, undefined, 7, 5)
      }
    } else {
      cloth(role === 'sack' ? FUR.wool : FUR.brown, 235)
      loft(
        g,
        [
          [1.65, 0.122, 0.128, -0.005, 0.7],
          [1.66, 0.145, 0.15, -0.005],
          [1.75, 0.142, 0.148, -0.01],
          [1.84, 0.118, 0.122, -0.02],
          [1.89, 0.07, 0.075, -0.03],
          [1.905, 0.001, 0.001, -0.035],
        ],
        9
      )
      if (role !== 'star') {
        cloth(FUR.wool)
        loft(
          g,
          [
            [1.545, 0.045, 0.02, 0.1],
            [1.57, 0.062, 0.028, 0.105],
            [1.59, 0.02, 0.015, 0.115],
          ],
          8
        )
      }
    }
  })
  part('body', () => {
    const sh = s => [s * 0.185, 1.375, 0]
    if (role === 'star') {
      sleeve(sh(1), [0.27, 1.13, 0.12], [0.07, 1.22, 0.31])
      sleeve(sh(-1), [-0.25, 1.1, 0.1], [0.06, 0.98, 0.31])
      g.set(MAT.PLANK).cyl(
        [0.065, 0.72, 0.33],
        [0.065, 2.62, 0.3],
        0.02,
        0.018,
        6
      )
    }
    if (role === 'lantern') {
      sleeve(sh(-1), [-0.3, 1.14, 0.1], [-0.33, 1.18, 0.4])
      sleeve(sh(1), [0.27, 1.12, 0.05], [0.1, 1.08, 0.22])
    }
    if (role === 'drum') {
      sleeve(sh(-1), [-0.32, 1.12, 0.08], [-0.2, 1.17, 0.36])
      g.push(trs([0.06, 0.98, 0.36], 0.35, 1, 0.1))
      g.set(MAT.PAINT_RED)
      g.push(trs([0, 0, 0], 0, 1, PI / 2))
      g.lathe(
        [
          [0.235, -0.12],
          [0.245, -0.11],
          [0.245, 0.11],
          [0.235, 0.12],
        ],
        16
      )
      g.set(MAT.WHITEWASH)
      loft(
        g,
        [
          [0.121, 0.23],
          [0.125, 0.12],
          [0.127, 0.001],
        ],
        16
      )
      g.pop()
      g.pop()
      cloth(FUR.brown)
      g.cyl([0.2, 1.42, 0.02], [-0.12, 1.08, 0.24], 0.02, 0.02, 5, {
        caps: false,
      })
    }
    if (role === 'sack') {
      sleeve(sh(1), [0.27, 1.2, 0.12], [0.14, 1.4, 0.16])
      sleeve(sh(-1), [-0.27, 1.12, -0.02], [-0.27, 0.9, 0.12])
      g.set(MAT.STRAW)
      loft(
        g,
        [
          [0.78, 0.05, 0.05, -0.27],
          [0.82, 0.17, 0.14, -0.3],
          [0.98, 0.215, 0.18, -0.31],
          [1.16, 0.19, 0.155, -0.28],
          [1.32, 0.1, 0.09, -0.2],
          [1.4, 0.055, 0.05, -0.12],
          [1.48, 0.08, 0.07, -0.08],
          [1.5, 0.001, 0.001, -0.08],
        ],
        12
      )
      g.set(MAT.PLANK).cyl(
        [-0.27, 0.95, 0.13],
        [-0.31, 0.02, 0.24],
        0.017,
        0.015,
        5
      )
    }
    if (role === 'child') {
      sleeve(sh(1), [0.27, 1.14, 0.06], [0.2, 0.98, 0.24])
      sleeve(sh(-1), [-0.27, 1.14, 0.02], [-0.33, 0.94, 0.1])
      g.set(MAT.STRAW)
      loft(
        g,
        [
          [0.7, 0.05, 0.04, 0.27],
          [0.74, 0.12, 0.09, 0.27],
          [0.88, 0.11, 0.08, 0.27],
          [0.97, 0.03, 0.03, 0.26],
        ],
        9
      )
    }
    if (goat) {
      sleeve(sh(1), [0.27, 1.16, 0.16], [0.08, 1.16, 0.4])
      sleeve(sh(-1), [-0.27, 1.16, 0.16], [0, 1.02, 0.4])
    }
  })
  if (role === 'star')
    part(
      'star',
      () => {
        const R = 0.46
        const r = 0.2
        const P = (k, q, z = 0) => {
          const a = (k * PI) / 8
          return [sin(a) * q, cos(a) * q, z]
        }
        for (const z of [1, -1])
          for (let k = 0; k < 16; k += 2)
            for (const s of [1, -1]) {
              const a = P(k, R)
              const b = P(k + s, r)
              const c = [0, 0, z * 0.12]
              g.set(MAT.GLASS, { aux: PAPER[s > 0 ? 0 : 1] })
              z * s > 0 ? g.tri(c, a, b) : g.tri(c, b, a)
            }
        g.set(MAT.GOLD)
        for (let k = 0; k < 16; k += 2) {
          const t = P(k, R)
          const a = P(k - 1, r)
          const b = P(k + 1, r)
          g.cyl(a, t, 0.014, 0.01, 4, { caps: false })
          g.cyl(t, b, 0.01, 0.014, 4, { caps: false })
          ball(g, P(k, R + 0.02), 0.028, undefined, 5, 3)
        }
        for (const z of [1, -1]) {
          g.push(trs([0, 0, z * 0.105], 0, 1, (z * PI) / 2))
          g.lathe(
            [
              [0.085, -0.02],
              [0.105, 0.005],
              [0.085, 0.022],
              [0.07, 0.012],
            ],
            12
          )
          g.set(MAT.GLASS, { aux: PAPER[1] }).cyl(
            [0, -0.03, 0],
            [0, 0.012, 0],
            0.072,
            0.072,
            10
          )
          g.set(MAT.GOLD)
          g.pop()
        }
      },
      [0.065, 2.72, 0.3]
    )
  if (role === 'lantern')
    part('lamp', () => lantern(g, 0.3, PAPER[2]), [-0.33, 1.15, 0.43])
  if (role === 'drum')
    part(
      'beat',
      () => {
        sleeve([0, 0, 0], [0.1, -0.24, 0.14], [0.02, -0.06, 0.36])
        g.set(MAT.PLANK).cyl(
          [0.02, -0.04, 0.36],
          [-0.06, -0.1, 0.58],
          0.014,
          0.014,
          5
        )
        ball(g, [-0.065, -0.105, 0.6], 0.04, undefined, 6, 4)
      },
      [0.2, 1.38, 0]
    )
  if (goat)
    part(
      'goat',
      () => {
        g.set(MAT.PLANK)
        g.cyl([0, -0.75, 0.02], [0, 0.02, 0], 0.02, 0.02, 5)
        cloth(FUR.brown)
        loft(
          g,
          [
            [-0.56, 0.05, 0.05, -0.02, 0.6],
            [-0.5, 0.115, 0.1, -0.03, 0.8],
            [-0.3, 0.13, 0.12, -0.05],
            [-0.1, 0.1, 0.1, -0.02],
            [0.04, 0.07, 0.08, 0.02],
          ],
          10
        )
        g.push(trs([0, 0.05, 0.05], 0, 1, PI / 2 + 0.3))
        cloth(FUR.wool)
        loft(
          g,
          [
            [-0.16, 0.06, 0.07],
            [-0.1, 0.1, 0.115],
            [0.02, 0.095, 0.105],
            [0.16, 0.06, 0.07],
            [0.27, 0.045, 0.05],
            [0.31, 0.001, 0.001],
          ],
          10
        )
        g.pop()
        g.set(MAT.PAINT_RED).box([0, -0.13, 0.19], [0.06, 0.03, 0.2], 0.01)
        cloth(FUR.brown)
        g.cyl([0, -0.12, 0.2], [0, -0.36, 0.17], 0.045, 0.008, 6)
        for (const s of [1, -1]) {
          g.set(MAT.STRAW)
          const H = [
            [0.045, 0.12, 0],
            [0.08, 0.27, -0.03],
            [0.13, 0.4, -0.12],
            [0.19, 0.47, -0.25],
          ]
          for (let i = 0; i < 3; i++)
            g.cyl(
              [s * H[i][0], H[i][1], H[i][2]],
              [s * H[i + 1][0], H[i + 1][1], H[i + 1][2]],
              0.034 - i * 0.009,
              0.026 - i * 0.009,
              7
            )
          cloth(FUR.brown)
          g.cyl(
            [s * 0.08, 0.07, -0.02],
            [s * 0.23, 0.03, -0.05],
            0.035,
            0.006,
            6
          )
          g.set(MAT.PAINT_RED).cyl(
            [s * 0.05, 0.16, -0.02],
            [s * 0.12, -0.18, -0.1],
            0.016,
            0.01,
            4
          )
          g.set(MAT.IRON)
          ball(g, [s * 0.05, 0.1, 0.12], 0.016, undefined, 5, 4)
        }
        g.set(MAT.GOLD)
        ball(g, [0, -0.2, 0.05], 0.035, undefined, 7, 5)
      },
      [0.04, 1.62, 0.42]
    )
  for (const s of [1, -1])
    part(s > 0 ? 'left' : 'right', () => {
      g.set(MAT.BARK)
      loft(
        g,
        [
          [0, 0.05, 0.13, 0.045, 0.5],
          [0.03, 0.06, 0.15, 0.05],
          [0.09, 0.055, 0.125, 0.035],
          [0.14, 0.058, 0.075, 0],
          [0.56, 0.08, 0.085, 0, 0.4],
        ],
        7
      )
    })
  return { g, parts }
}

const BAND = [
  { role: 'star', back: 0, side: -0.1, spot: [-0.35, 7.5], size: 1.04 },
  { role: 'lantern', back: 1.15, side: 0.55, spot: [0.95, 7.15], size: 0.97 },
  { role: 'child', back: 1.7, side: -0.45, spot: [0.3, 6.85], size: 0.7 },
  { role: 'goat', back: 2.9, side: 0.3, spot: [-1.45, 6.95], size: 1.0 },
  { role: 'drum', back: 3.6, side: -0.6, spot: [-1.35, 8.25], size: 1.02 },
  { role: 'sack', back: 4.7, side: 0.25, spot: [1.35, 8.35], size: 1.05 },
]

const hash11 = p => {
  let q = (p * 0.1031) % 1
  q *= q + 33.33
  q *= q + q
  return q % 1
}

const PAPER = [0.6, 0.8, 0.1].map(w => {
  let best = 0
  for (let k = 1; k < 256; k++)
    if (abs(hash11(k) - w) < abs(hash11(best) - w)) best = k
  return best
})

const SING = 11
const CYCLE = 1.22
const DUTY = 0.6

export function createCarolers(scene) {
  const tour = buildTour()
  const M = tour.pts.length
  const prints = []
  const at = s => {
    const f = (((s / STEP) % M) + M) % M
    const i = Math.floor(f)
    const a = tour.pts[i]
    const b = tour.pts[(i + 1) % M]
    return [lerp(a[0], b[0], f - i), lerp(a[1], b[1], f - i)]
  }
  const start = 1.2
  const team = BAND.map((b, i) => {
    const { g, parts } = buildWalker(b.role)
    const live = liveMesh(
      scene,
      g.build(),
      [{ x: 0, y: 0, z: 0, id: 9, seed: 0 }],
      { views: 'mr', label: 'caroler ' + b.role }
    )
    const p = at(start - b.back)
    return {
      ...b,
      i,
      g,
      parts,
      live,
      p,
      yaw: 0,
      phase: i * 0.37,
      gait: 0,
      down: [true, true],
      speed: 0,
      lit: 0,
      open: 0,
    }
  })
  const shade = buildShade(scene, team.length)
  let dist = start
  let held = 0
  let next = 0
  let gather = 0
  let t = 0
  let tick = 0
  let lamp = [0, 0, 0]
  const place = (w, s) => {
    const a = at(s - w.back)
    const b = at(s - w.back + 0.5)
    const l = hypot(b[0] - a[0], b[1] - a[1]) || 1
    const side = w.side + 0.12 * sin(t * 0.21 + w.i * 2.4)
    return [
      a[0] - ((b[1] - a[1]) / l) * side,
      a[1] + ((b[0] - a[0]) / l) * side,
    ]
  }

  function step(w, target, face, dt, singing) {
    const dx = target[0] - w.p[0]
    const dz = target[1] - w.p[1]
    const moved = hypot(dx, dz)
    const v = moved / dt
    w.p = target
    w.speed = damp(w.speed, min(v, 3), 6, dt)
    const going = smoothstep(0.12, 0.45, w.speed)
    w.gait = damp(w.gait, going, 7, dt)
    const want = v > 0.2 ? Math.atan2(dx, dz) : (face ?? w.yaw)
    let d = (want - w.yaw) % TAU
    if (d > PI) d -= TAU
    if (d < -PI) d += TAU
    w.yaw += d * (1 - Math.exp(-5 * dt))
    w.phase += moved / (CYCLE * w.size)
    const k = w.gait
    const F = [sin(w.yaw), cos(w.yaw)]
    const y = terrainH(w.p[0], w.p[1])
    const beat = t * TAU * 1.05
    const sing = singing * (1 - k)
    const foot = [0, 0.5].map((o, j) => {
      const u = (((w.phase + o) % 1) + 1) % 1
      const on = u < DUTY
      const half = (CYCLE * DUTY) / 2
      const z = on
        ? lerp(half, -half, u / DUTY)
        : lerp(-half, half, smoothstep(0, 1, (u - DUTY) / (1 - DUTY)))
      const lift = on ? 0 : sin(((u - DUTY) / (1 - DUTY)) * PI)
      const x = j ? -0.105 : 0.105
      const Z = z * k * w.size
      const X = x * w.size
      const wx = w.p[0] + F[0] * Z + F[1] * X
      const wz = w.p[1] + F[1] * Z - F[0] * X
      if (on && !w.down[j] && k > 0.5 && prints.length < 6)
        prints.push([wx, wz])
      w.down[j] = on
      return {
        x,
        z: z * k,
        y: (terrainH(wx, wz) - y) / w.size + lift * 0.13 * k - 0.05,
        pitch: (on ? -z * 0.55 : -z * 0.4 + lift * 0.55) * k,
      }
    })
    const ph = w.phase * TAU
    const hop = w.role === 'goat' ? sing : 0
    const bob =
      0.028 * cos(ph * 2 - 0.75 * PI) * k +
      0.012 * sin(beat + w.i) * sing +
      0.1 * abs(sin(beat)) * hop
    const sway =
      0.03 * sin(ph + 0.3) * k + 0.03 * sin(beat * 0.5 + w.i * 0.9) * sing
    const B = trs(
      [sway, bob + (foot[0].y + foot[1].y) * 0.35, 0],
      0.07 * sin(ph) * k + 0.3 * sin(beat * 0.5) * hop,
      1,
      0.045 * k +
        0.03 * sin(ph * 2) * k +
        0.02 * sin(beat) * sing +
        (w.role === 'goat' ? 0.16 : w.role === 'sack' ? 0.13 : 0),
      -0.035 * sin(ph + 0.3) * k - 0.03 * sin(beat * 0.5 + w.i * 0.9) * sing
    )
    const bend = (x, y_, z) => {
      if (y_ > 0.98) return z
      const h = min(1, (0.98 - y_) / 0.55)
      const l = smoothstep(-0.12, 0.12, x)
      const q = lerp(foot[1].z, foot[0].z, l)
      const f = smoothstep(-0.12, 0.12, z)
      return z + h * h * 0.66 * (max(0, q) * f + min(0, q) * (1 - f))
    }
    for (const part of w.parts) {
      const { kind, pivot } = part
      let m = B
      let hem = null
      if (kind === 'body') hem = bend
      else if (kind === 'left' || kind === 'right') {
        const f = foot[kind === 'left' ? 0 : 1]
        m = trs([f.x + sway * 0.4, f.y, f.z], 0, 1, f.pitch)
      } else
        m = mulM(
          B,
          trs(
            pivot,
            0,
            1,
            kind === 'lamp'
              ? 0.16 * sin(ph * 2 - 0.6) * k - 0.05
              : kind === 'beat'
                ? 0.28 * max(0, sin(beat * 2)) * (0.45 + 0.55 * sing)
                : kind === 'goat'
                  ? 0.1 * sin(ph * 2) * k + 0.38 * sin(beat) * hop
                  : 0,
            kind === 'star' ? t * 0.55 : kind === 'lamp' ? 0.1 * sin(ph) * k : 0
          )
        )
      if (kind === 'lamp') {
        const c = xform(m, [0, -0.2, 0.12])
        w.lamp = [
          w.p[0] + (c[0] * F[1] + c[2] * F[0]) * w.size,
          y + c[1] * w.size,
          w.p[1] + (-c[0] * F[0] + c[2] * F[1]) * w.size,
        ]
      }
      pose(w.live, w.g, part.from, part.to, m, hem)
    }
    w.live.flush()
    return y
  }
  const api = {
    update(state, dt, walkers) {
      dt = clamp(dt, 1e-4, 0.1)
      t += dt
      if (walkers < 0.01) {
        dist = start
        next = 0
        held = gather = 0
        for (const w of team) {
          w.p = place(w, dist)
          w.live.item.count = 0
        }
        lamp = [team[1].p[0], CHURCH.y + 1, team[1].p[1]]
        shade.item.count = 0
        return
      }
      const stop = tour.stops[next]
      const ahead = stop.s - dist
      if (held > 0) {
        held -= dt
        gather = min(1, gather + dt / 4.2)
        if (held <= 0) {
          dist = stop.s + 5.2
          held = 0
          next = (next + 1) % tour.stops.length
        }
      } else {
        gather = max(0, gather - dt / 4.2)
        dist += dt * 1.1 * (0.55 + 0.45 * smoothstep(0, 1, 1 - gather))
        if (ahead > 0 && ahead < dt * 1.2) held = SING
        if (dist > tour.length + start) dist -= tour.length
      }
      const door =
        held > 0
          ? stop.hut
          : tour.stops[(next + tour.stops.length - 1) % tour.stops.length].hut
      const probe = team[tick++ % team.length]
      probe.open = moonlit(probe.p[0], probe.p[1])
      for (const w of team) {
        w.lit = damp(w.lit, w.open, 3, dt)
        const size = smoothstep(w.i / 7, w.i / 7 + 0.16, walkers)
        const g = smoothstep(0, 1, gather)
        let p = place(w, dist)
        let face = null
        if (g > 0) {
          const [r, d] = w.spot
          const f = [sin(door.yaw), cos(door.yaw)]
          const q = [door.x + f[0] * d + f[1] * r, door.z + f[1] * d - f[0] * r]
          p = [lerp(p[0], q[0], g), lerp(p[1], q[1], g)]
          face = Math.atan2(door.x + f[0] * 3 - q[0], door.z + f[1] * 3 - q[1])
        }
        const y = step(w, p, face, dt, g)
        const it = w.live.item
        it.count = size > 0.01 ? 1 : 0
        it.data.set([w.p[0], y, w.p[1], w.size * size, w.yaw])
        it.update()
        shade.cast(w, y, size)
      }
      shade.flush()
      lamp = team[1].lamp
    },
    pos: () => lamp,
    steps: () => prints.splice(0, 6),
  }
  api.update({}, 1 / 60, 0)
  return api
}

const BULK = [
  ...HUTS.map(h => [h.x, h.z, 4.6, h.y + 6.2]),
  [...yard(0, 0), 4.2, CHURCH.y + 10],
  [...yard(SIDE.x0, 0), 3.4, CHURCH.y + 7],
  [...yard(SIDE.x1, 0), 3.4, CHURCH.y + 7],
  [TREE.x, TREE.z, 3.6, TREE.y + 11],
]

function moonlit(x, z) {
  const y = terrainH(x, z) + 0.9
  const h = hypot(MOON_DIR[0], MOON_DIR[2])
  const dx = MOON_DIR[0] / h
  const dz = MOON_DIR[2] / h
  let free = 1
  for (let k = 1.5; k < 40; k += 2) {
    const X = x + dx * k
    const Z = z + dz * k
    const Y = y + (k * MOON_DIR[1]) / h
    let top = terrainH(X, Z)
    for (const [bx, bz, r, t] of BULK) {
      const d = hypot(X - bx, Z - bz)
      if (d < r) top = max(top, t - 2.5 * (d / r) ** 2)
    }
    free = min(free, smoothstep(-0.6, 0.6, Y - top))
  }
  return free
}

function buildShade(scene, count) {
  const R = 9
  const C = 5
  const h = hypot(MOON_DIR[0], MOON_DIR[2])
  const d = [-MOON_DIR[0] / h, -MOON_DIR[2] / h]
  const rise = MOON_DIR[1] / h
  const g = new Geo()
  const wide = [0.17, 0.24, 0.33, 0.31, 0.23, 0.24, 0.2, 0.13, 0.02]
  const N = k => v3.norm([d[0] * k, 1, d[1] * k])
  const core = N(0.92)
  const rim = N(0.42)
  g.set(MAT.SNOW)
  for (let w = 0; w < count; w++) {
    const k = g.count
    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++)
        g.vert([r, 0, c], c === 0 || c === C - 1 || r === R - 1 ? rim : core, {
          ao: 140,
        })
    for (let r = 0; r < R - 1; r++)
      for (let c = 0; c < C - 1; c++) {
        const a = k + r * C + c
        g.i.push(a, a + 1, a + C + 1, a, a + C + 1, a + C)
      }
  }
  const live = liveMesh(scene, g.build(), [{ x: 0, y: 0, z: 0 }], {
    views: 'm',
    label: 'caroler shadows',
  })
  return {
    item: live.item,
    flush: live.flush,
    cast(w, y, size) {
      size *= w.lit
      const tall = 1.9 * w.size * size
      const slope = (terrainH(w.p[0] + d[0] * 3, w.p[1] + d[1] * 3) - y) / 3
      const len = min(tall / max(0.2, rise + slope), 6)
      const o = w.i * R * C * 5
      const f = live.pos
      live.item.count = 1
      for (let r = 0; r < R; r++) {
        const u = r / (R - 1)
        const cx = w.p[0] + d[0] * len * u
        const cz = w.p[1] + d[1] * len * u
        const Y = terrainH(cx, cz) + 0.045
        for (let c = 0; c < C; c++) {
          const q = ((c / (C - 1)) * 2 - 1) * wide[r] * w.size * size
          const k = o + (r * C + c) * 5
          f[k] = cx - d[1] * q
          f[k + 1] = Y
          f[k + 2] = cz + d[0] * q
        }
      }
    },
  }
}
