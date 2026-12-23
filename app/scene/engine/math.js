export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1
    return [a[0] / l, a[1] / l, a[2] / l]
  },
  lerp: (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t

export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt))

export const ident = () =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

export function mulM(a, b, o = new Float32Array(16)) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3]
  return o
}

export function lookAt(eye, at, up = [0, 1, 0]) {
  const z = v3.norm(v3.sub(eye, at))
  const x = v3.norm(v3.cross(up, z))
  const y = v3.cross(z, x)
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -v3.dot(x, eye),
    -v3.dot(y, eye),
    -v3.dot(z, eye),
    1,
  ])
}

export function perspRevZ(fovY, aspect, near) {
  const f = 1 / Math.tan(fovY / 2)
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    0,
    -1,
    0,
    0,
    near,
    0,
  ])
}

export function ortho(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l),
    0,
    0,
    0,
    0,
    2 / (t - b),
    0,
    0,
    0,
    0,
    -1 / (f - n),
    0,
    -(r + l) / (r - l),
    -(t + b) / (t - b),
    -n / (f - n),
    1,
  ])
}

export function invM(m) {
  const o = new Float32Array(16)
  const [a, b, c, d, e, f, g, h, i, j, k, l, n, p, q, r] = m
  const A = a * f - b * e
  const B = a * g - c * e
  const C = a * h - d * e
  const D = b * g - c * f
  const E = b * h - d * f
  const F = c * h - d * g
  const G = i * p - j * n
  const H = i * q - k * n
  const I = i * r - l * n
  const J = j * q - k * p
  const K = j * r - l * p
  const L = k * r - l * q
  let D0 = A * L - B * K + C * J + D * I - E * H + F * G
  D0 = 1 / D0
  o[0] = (f * L - g * K + h * J) * D0
  o[1] = (c * K - b * L - d * J) * D0
  o[2] = (p * F - q * E + r * D) * D0
  o[3] = (k * E - j * F - l * D) * D0
  o[4] = (g * I - e * L - h * H) * D0
  o[5] = (a * L - c * I + d * H) * D0
  o[6] = (q * C - n * F - r * B) * D0
  o[7] = (i * F - k * C + l * B) * D0
  o[8] = (e * K - f * I + h * G) * D0
  o[9] = (b * I - a * K - d * G) * D0
  o[10] = (n * E - p * C + r * A) * D0
  o[11] = (j * C - i * E - l * A) * D0
  o[12] = (f * H - e * J - g * G) * D0
  o[13] = (a * J - b * H + c * G) * D0
  o[14] = (p * B - n * D - q * A) * D0
  o[15] = (i * D - j * B + k * A) * D0
  return o
}

export const xform = (m, p, w = 1) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w,
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w,
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w,
  m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] * w,
]

export const trs = (t = [0, 0, 0], yaw = 0, s = 1, pitch = 0, roll = 0) => {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cx = Math.cos(pitch)
  const sx = Math.sin(pitch)
  const cz = Math.cos(roll)
  const sz = Math.sin(roll)
  const S = Array.isArray(s) ? s : [s, s, s]
  const r = [
    cy * cz + sy * sx * sz,
    cx * sz,
    -sy * cz + cy * sx * sz,
    -cy * sz + sy * sx * cz,
    cx * cz,
    sy * sz + cy * sx * cz,
    sy * cx,
    -sx,
    cy * cx,
  ]
  return new Float32Array([
    r[0] * S[0],
    r[1] * S[0],
    r[2] * S[0],
    0,
    r[3] * S[1],
    r[4] * S[1],
    r[5] * S[1],
    0,
    r[6] * S[2],
    r[7] * S[2],
    r[8] * S[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ])
}

export function rng(seed = 1) {
  let s = seed >>> 0
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  f.range = (a, b) => a + (b - a) * f()
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f())
  f.pick = arr => arr[Math.floor(f() * arr.length)]
  return f
}

const h2 = (x, y) => {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export function noise2(x, y) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  let f = x - i
  let g = y - j
  f = f * f * f * (f * (f * 6 - 15) + 10)
  g = g * g * g * (g * (g * 6 - 15) + 10)
  return lerp(
    lerp(h2(i, j), h2(i + 1, j), f),
    lerp(h2(i, j + 1), h2(i + 1, j + 1), f),
    g
  )
}

export function fbm2(x, y, o = 5) {
  let a = 0.5
  let s = 0
  let n = 0
  for (let k = 0; k < o; k++) {
    s += a * noise2(x, y)
    n += a
    const X = x * 1.6 - y * 1.2
    y = x * 1.2 + y * 1.6
    x = X + 17.3
    y += 5.1
    a *= 0.5
  }
  return s / n
}
