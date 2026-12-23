import { v3, ident, mulM } from './math.js'

export const MAT = {
  SNOW: 0,
  LOG: 1,
  PLANK: 2,
  SHINGLE: 3,
  GLASS: 4,
  WHITEWASH: 5,
  NEEDLE: 6,
  BARK: 7,
  GOLD: 8,
  STONE: 9,
  PAINT_BLUE: 10,
  PAINT_RED: 11,
  STRAW: 12,
  BAUBLE: 13,
  COAT: 14,
  BULB: 15,
  SKIN: 16,
  IRON: 17,
}

export class Geo {
  constructor() {
    this.p = []
    this.n = []
    this.a = []
    this.i = []
    this.stack = []
    this.m = ident()
    this.set(0)
  }
  set(mat, { ao = 255, snow = 0, aux = 0 } = {}) {
    this.mat = mat
    this.ao = ao
    this.snow = snow
    this.aux = aux
    return this
  }
  push(m) {
    this.stack.push(this.m)
    this.m = mulM(this.m, m)
    return this
  }
  pop() {
    this.m = this.stack.pop()
    return this
  }
  get count() {
    return this.p.length / 3
  }
  vert(p, n, o) {
    const m = this.m
    const k = this.count
    this.p.push(
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
    )
    const s0 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
    const s1 = m[4] * m[4] + m[5] * m[5] + m[6] * m[6]
    const s2 = m[8] * m[8] + m[9] * m[9] + m[10] * m[10]
    const a = n[0] / s0
    const b = n[1] / s1
    const c = n[2] / s2
    const N = v3.norm([
      m[0] * a + m[4] * b + m[8] * c,
      m[1] * a + m[5] * b + m[9] * c,
      m[2] * a + m[6] * b + m[10] * c,
    ])
    this.n.push(N[0], N[1], N[2])
    this.a.push(
      this.mat,
      o?.ao ?? this.ao,
      o?.snow ?? this.snow,
      o?.aux ?? this.aux
    )
    return k
  }
  tri(a, b, c, o) {
    const n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(c, a)))
    const k = this.vert(a, n, o)
    this.vert(b, n, o)
    this.vert(c, n, o)
    this.i.push(k, k + 1, k + 2)
    return this
  }
  quad(a, b, c, d, o) {
    const n = v3.norm(v3.cross(v3.sub(c, a), v3.sub(d, b)))
    const k = this.vert(a, n, o)
    this.vert(b, n, o)
    this.vert(c, n, o)
    this.vert(d, n, o)
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    return this
  }
  box(c, s, bevel = 0, o) {
    const h = [s[0] / 2, s[1] / 2, s[2] / 2]
    const b = Math.min(bevel, h[0] * 0.99, h[1] * 0.99, h[2] * 0.99)
    const P = (x, y, z) => [c[0] + x, c[1] + y, c[2] + z]
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        const u = (ax + 1) % 3
        const v = (ax + 2) % 3
        const q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => {
          const r = [0, 0, 0]
          r[ax] = sg * h[ax]
          r[u] = i * (h[u] - b)
          r[v] = j * (h[v] - b)
          return P(...r)
        })
        if (sg > 0) this.quad(q[0], q[1], q[2], q[3], o)
        else this.quad(q[3], q[2], q[1], q[0], o)
      }
    if (b > 0) {
      for (let ax = 0; ax < 3; ax++) {
        const u = (ax + 1) % 3
        const v = (ax + 2) % 3
        for (const i of [1, -1])
          for (const j of [1, -1]) {
            const mk = (t, k) => {
              const r = [0, 0, 0]
              r[ax] = t * (h[ax] - b)
              r[u] = i * (k ? h[u] : h[u] - b)
              r[v] = j * (k ? h[v] - b : h[v])
              return P(...r)
            }
            const A = mk(-1, 1)
            const B = mk(1, 1)
            const C = mk(1, 0)
            const D = mk(-1, 0)
            if (i * j > 0) this.quad(D, C, B, A, o)
            else this.quad(A, B, C, D, o)
          }
      }
      for (const i of [1, -1])
        for (const j of [1, -1])
          for (const k of [1, -1]) {
            const A = P(i * h[0], j * (h[1] - b), k * (h[2] - b))
            const B = P(i * (h[0] - b), j * h[1], k * (h[2] - b))
            const C = P(i * (h[0] - b), j * (h[1] - b), k * h[2])
            if (i * j * k > 0) this.tri(A, B, C, o)
            else this.tri(A, C, B, o)
          }
    }
    return this
  }
  cyl(a, b, ra, rb = ra, seg = 8, { caps = true, o } = {}) {
    const d = v3.sub(b, a)
    const L = v3.len(d)
    const y = v3.norm(d)
    const x = v3.norm(v3.cross(Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], y))
    const z = v3.cross(x, y)
    const sl = (ra - rb) / L
    const k = this.count
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2
      const r = v3.add(v3.mul(x, Math.cos(t)), v3.mul(z, -Math.sin(t)))
      const n = v3.norm(v3.mad(r, y, sl))
      this.vert(v3.mad(a, r, ra), n, o)
      this.vert(v3.mad(b, r, rb), n, o)
      if (i < seg) {
        const q = k + i * 2
        this.i.push(q, q + 2, q + 3, q, q + 3, q + 1)
      }
    }
    if (caps)
      for (const [c, r, s] of [
        [a, ra, -1],
        [b, rb, 1],
      ]) {
        if (r < 1e-4) continue
        const n = v3.mul(y, s)
        const q = this.vert(c, n, o)
        for (let i = 0; i <= seg; i++) {
          const t = (i / seg) * Math.PI * 2
          this.vert(
            v3.mad(
              c,
              v3.add(v3.mul(x, Math.cos(t)), v3.mul(z, -Math.sin(t))),
              r
            ),
            n,
            o
          )
        }
        for (let i = 0; i < seg; i++)
          s > 0
            ? this.i.push(q, q + 1 + i, q + 2 + i)
            : this.i.push(q, q + 2 + i, q + 1 + i)
      }
    return this
  }
  lathe(profile, seg = 24, { smooth = true, phase = 0, o } = {}) {
    const N = profile.length
    const nr = profile.map((_, i) => {
      const a = profile[Math.max(0, i - 1)]
      const b = profile[Math.min(N - 1, i + 1)]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
    })
    if (smooth) {
      const k = this.count
      for (let j = 0; j <= seg; j++) {
        const t = phase + (j / seg) * Math.PI * 2
        const c = Math.cos(t)
        const s = Math.sin(t)
        for (let i = 0; i < N; i++)
          this.vert(
            [profile[i][0] * c, profile[i][1], -profile[i][0] * s],
            [nr[i][0] * c, nr[i][1], -nr[i][0] * s],
            o
          )
      }
      for (let j = 0; j < seg; j++)
        for (let i = 0; i < N - 1; i++) {
          const q = k + j * N + i
          this.i.push(q, q + N, q + N + 1, q, q + N + 1, q + 1)
        }
    } else
      for (let j = 0; j < seg; j++)
        for (let i = 0; i < N - 1; i++) {
          const P = (jj, ii) => {
            const t = phase + (jj / seg) * Math.PI * 2
            return [
              profile[ii][0] * Math.cos(t),
              profile[ii][1],
              -profile[ii][0] * Math.sin(t),
            ]
          }
          this.quad(P(j, i), P(j + 1, i), P(j + 1, i + 1), P(j, i + 1), o)
        }
    return this
  }
  patch(f, nu, nv, o) {
    const k = this.count
    const e = 1e-3
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu
        const v = j / nv
        const du = v3.sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v))
        const dv = v3.sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e)))
        this.vert(
          f(u, v),
          v3.norm(v3.cross(du, dv)),
          typeof o === 'function' ? o(u, v) : o
        )
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = k + j * (nu + 1) + i
        const r = q + nu + 1
        this.i.push(q, q + 1, r + 1, q, r + 1, r)
      }
    return this
  }
  nets(sdf, min, max, cell, o) {
    const nx = Math.ceil((max[0] - min[0]) / cell) + 1
    const ny = Math.ceil((max[1] - min[1]) / cell) + 1
    const nz = Math.ceil((max[2] - min[2]) / cell) + 1
    const F = new Float32Array(nx * ny * nz)
    const id = (x, y, z) => x + nx * (y + ny * z)
    const V = new Int32Array(nx * ny * nz).fill(-1)
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++)
          F[id(x, y, z)] = sdf(
            min[0] + x * cell,
            min[1] + y * cell,
            min[2] + z * cell
          )
    const E = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ]
    const h = cell * 0.5
    for (let z = 0; z < nz - 1; z++)
      for (let y = 0; y < ny - 1; y++)
        for (let x = 0; x < nx - 1; x++) {
          const c = [0, 1, 2, 3, 4, 5, 6, 7].map(
            k => F[id(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))]
          )
          let mask = 0
          for (let k = 0; k < 8; k++) if (c[k] < 0) mask |= 1 << k
          if (mask === 0 || mask === 255) continue
          const s = [0, 0, 0]
          let q = 0
          for (const [a, b] of E)
            if (c[a] < 0 !== c[b] < 0) {
              const t = c[a] / (c[a] - c[b])
              for (let d = 0; d < 3; d++) {
                const A = (a >> d) & 1
                const B = (b >> d) & 1
                s[d] += A + (B - A) * t
              }
              q++
            }
          const p = [
            min[0] + (x + s[0] / q) * cell,
            min[1] + (y + s[1] / q) * cell,
            min[2] + (z + s[2] / q) * cell,
          ]
          const n = v3.norm([
            sdf(p[0] + h, p[1], p[2]) - sdf(p[0] - h, p[1], p[2]),
            sdf(p[0], p[1] + h, p[2]) - sdf(p[0], p[1] - h, p[2]),
            sdf(p[0], p[1], p[2] + h) - sdf(p[0], p[1], p[2] - h),
          ])
          V[id(x, y, z)] = this.vert(
            p,
            n,
            typeof o === 'function' ? o(p, n) : o
          )
        }
    for (let z = 1; z < nz - 1; z++)
      for (let y = 1; y < ny - 1; y++)
        for (let x = 1; x < nx - 1; x++) {
          const f = F[id(x, y, z)] < 0
          const Q = (a, b, c, d, w) => {
            if (a < 0 || b < 0 || c < 0 || d < 0) return
            w ? this.i.push(a, b, c, a, c, d) : this.i.push(a, c, b, a, d, c)
          }
          if (f !== F[id(x + 1, y, z)] < 0)
            Q(
              V[id(x, y - 1, z - 1)],
              V[id(x, y, z - 1)],
              V[id(x, y, z)],
              V[id(x, y - 1, z)],
              f
            )
          if (f !== F[id(x, y + 1, z)] < 0)
            Q(
              V[id(x - 1, y, z - 1)],
              V[id(x - 1, y, z)],
              V[id(x, y, z)],
              V[id(x, y, z - 1)],
              f
            )
          if (f !== F[id(x, y, z + 1)] < 0)
            Q(
              V[id(x - 1, y - 1, z)],
              V[id(x, y - 1, z)],
              V[id(x, y, z)],
              V[id(x - 1, y, z)],
              f
            )
        }
    return this
  }
  add(g) {
    const k = this.count
    const c = g.count
    const save = [this.mat]
    for (let j = 0; j < c; j++) {
      this.mat = g.a[j * 4]
      this.vert(
        [g.p[j * 3], g.p[j * 3 + 1], g.p[j * 3 + 2]],
        [g.n[j * 3], g.n[j * 3 + 1], g.n[j * 3 + 2]],
        { ao: g.a[j * 4 + 1], snow: g.a[j * 4 + 2], aux: g.a[j * 4 + 3] }
      )
    }
    for (const q of g.i) this.i.push(q + k)
    this.mat = save[0]
    return this
  }
  build() {
    const c = this.count
    const buf = new ArrayBuffer(c * 20)
    const f = new Float32Array(buf)
    const s = new Int8Array(buf)
    const u = new Uint8Array(buf)
    const min = [1e9, 1e9, 1e9]
    const max = [-1e9, -1e9, -1e9]
    for (let j = 0; j < c; j++) {
      for (let d = 0; d < 3; d++) {
        const x = this.p[j * 3 + d]
        f[j * 5 + d] = x
        if (x < min[d]) min[d] = x
        if (x > max[d]) max[d] = x
        s[j * 20 + 12 + d] = Math.round(
          Math.max(-1, Math.min(1, this.n[j * 3 + d])) * 127
        )
      }
      for (let d = 0; d < 4; d++)
        u[j * 20 + 16 + d] = Math.max(
          0,
          Math.min(255, Math.round(this.a[j * 4 + d]))
        )
    }
    return {
      vertices: buf,
      indices: new Uint32Array(this.i),
      vertexCount: c,
      indexCount: this.i.length,
      min,
      max,
    }
  }
}

export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

export const smax = (a, b, k) => -smin(-a, -b, k)
