const SR = 44100
const PR = 32000
const BPM = 164
const E = 30 / BPM
const BAR = 6 * E
const BLOCK = 4 * BAR
const TAU = Math.PI * 2
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

const hz = m => 440 * 2 ** ((m - 69) / 12)

const rng = s => () => {
  s = (s + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const gauss = r => (r() + r() + r() - 1.5) * 1.15

const curve = (a, u) => {
  const x = clamp(u) * (a.length - 1)
  const i = Math.min(a.length - 2, x | 0)
  return lerp(a[i], a[i + 1], x - i)
}

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const midi = s =>
  PC[s[0]] + (s[1] === 'b' ? -1 : s[1] === '#' ? 1 : 0) + 12 * (+s.at(-1) + 1)

const line = (str, up = 0) => {
  let t = 0
  const out = []
  for (const w of str.trim().split(/\s+/)) {
    const [n, d] = w.split('/')
    if (n !== '-') out.push({ t, d: +d, m: midi(n) + up })
    t += +d
  }
  return out
}

const rep = (s, n) => Array(n).fill(s).join(' ')
const beat4 = n => `${n}/2 ${n}/1 ${n}/1 ${n}/2`
const UP = (s, k = 1) => s.replace(/\d(?=\/)/g, d => +d + k)
const OST = 'Bb4/2 A4/1 Bb4/1 G4/2'
const LOW = 'Bb3/2 A3/1 Bb3/1 G3/2'
const RISE = 'D4/1 E4/1 F#4/1 G4/1 A4/1 Bb4/1 C5/1 D5/1 C5/2 Bb4/2'

const SCORE = {
  a: { S: rep(OST, 4) },
  b: { S: rep(OST, 4), A: 'G4/6 F4/6 Eb4/6 D4/6' },
  c: { S: rep(OST, 4), A: 'G4/6 F4/6 Eb4/6 D4/6', T: 'Eb4/6 D4/6 C4/6 G3/6' },
  d: {
    S: rep(OST, 4),
    A: rep(beat4('G4'), 4),
    T: ['C4', 'D4', 'Eb4', 'D4'].map(beat4).join(' '),
    B: ['Eb3', 'G3', 'C4', 'G3'].map(beat4).join(' '),
  },
  e: {
    S: rep('D5/2 C5/1 D5/1 Bb4/2', 4),
    A: rep(OST, 4),
    T: 'D4/6 E4/6 F4/2 Eb4/2 D4/2 G4/1 F4/1 Eb4/2 D4/2',
    B: rep(beat4('G3'), 4),
  },
  f: {
    S: `G5/2 G5/1 G5/1 F5/1 Eb5/1 D5/2 D5/1 D5/1 C5/1 Bb4/1 C5/2 C5/1 C5/1 D5/1 C5/1 ${beat4('G4')}`,
    A: rep(beat4('G4'), 4),
    T: `D4/2 Eb4/1 Eb4/1 D4/1 C4/1 ${beat4('D4')} Eb4/2 Eb4/1 Eb4/1 F4/1 Eb4/1 ${beat4('D4')}`,
    B: rep(LOW, 4),
  },
  g: {
    S: rep(RISE, 2),
    A: rep('D4/6 E4/2 F#4/2 G4/2', 2),
    T: rep(LOW, 4),
    B: 'D3/6 D3/6 D3/6 D3/4 Eb3/2',
  },
  h: {
    S: rep(OST, 4),
    A: 'D4/6 C4/6 F4/6 Eb4/6',
    T: 'G3/24',
    B: 'F3/6 Eb3/6 D3/6 C3/6',
  },
  k: {
    S: 'G4/18 D5/2 C5/1 D5/1 G4/2',
    A: `D4/18 ${OST}`,
    T: `${rep(LOW, 3)} -/6`,
    B: 'G2/24',
  },
}

const CHORD = Object.fromEntries(
  Object.entries({
    a: 'G3 D4 G4 Bb4 D5|G3 D4 G4 Bb4 D5|G3 D4 G4 Bb4 D5|G3 D4 G4 Bb4 D5',
    b: 'G3 D4 G4 Bb4 D5|F3 D4 F4 Bb4 D5|Eb3 Bb3 Eb4 G4 Bb4|D3 Bb3 D4 G4 Bb4',
    c: 'Eb3 Bb3 Eb4 G4 Bb4|D3 Bb3 F4 Bb4 D5|C4 Eb4 G4 C5 Eb5|G3 D4 G4 Bb4 D5',
    d: 'Eb3 C4 Eb4 G4 C5|G3 D4 G4 Bb4 D5|C4 Eb4 G4 C5 Eb5|G3 D4 G4 Bb4 D5',
    e: 'G3 D4 G4 Bb4 D5|G3 C4 E4 G4 C5|G3 D4 F4 Bb4 D5|G3 D4 G4 Bb4 D5',
    f: 'G3 D4 G4 Bb4 D5|G3 D4 G4 Bb4 D5|C4 Eb4 G4 C5 Eb5|G3 D4 G4 Bb4 D5',
    g: 'D3 A3 D4 F#4 A4|D3 C4 F#4 A4 C5|D3 A3 D4 F#4 A4|D3 C4 F#4 A4 C5',
    h: 'F3 D4 G4 Bb4 D5|Eb3 C4 G4 Bb4 C5|D3 D4 G4 Bb4 D5|C4 Eb4 G4 C5 Eb5',
  }).map(([k, v]) => [k, v.split('|').map(c => c.split(' ').map(midi))])
)

CHORD.k = CHORD.z = CHORD.a
CHORD.L = CHORD.g

const H = 32

function perform(notes, total, rate, o, r) {
  const n = Math.ceil((total * rate) / H) + 2
  const dt = H / rate
  const P = new Float32Array(n)
  const A = new Float32Array(n)
  const st = notes.map(q => Math.max(0.004, q.t * E + gauss(r) * o.loose))
  const det = o.off ?? 0
  const vr = o.vibRate * (0.92 + 0.16 * r())
  const depth = o.vib * (0.75 + 0.5 * r())
  const tr = 10 + 2.5 * r()
  const k = t => 1 - Math.exp(-dt / t)
  const kg = k(o.glide * (0.8 + 0.4 * r()))
  const ka = k(o.att)
  const kr = k(o.rel)
  let i = 0
  let p = notes[0].m - o.scoop
  let a = 0
  let drift = 0
  let vib = r() * TAU
  let shim = 0
  for (let c = 0; c < n; c++) {
    const x = c * dt
    while (i + 1 < notes.length && x >= st[i + 1]) i++
    const q = notes[i]
    const prev = notes[i - 1]
    const next = notes[i + 1]
    const s = x - st[i]
    const tied = next && next.t <= q.t + q.d + 0.01
    const end = tied ? st[i + 1] : (q.t + q.d) * E - o.gap
    let v = 0
    if (s >= 0 && x < end) {
      v = curve(o.dyn, x / BLOCK)
      const L = end - st[i]
      if (L > 0.5)
        v *= 1 + o.swell * (Math.sin(Math.PI * Math.min(1, s / L)) - 0.5)
      if (prev && prev.t + prev.d >= q.t - 0.01)
        v *=
          1 -
          (prev.m === q.m ? o.dipSame : o.dip) * Math.exp(-((s / 0.036) ** 2))
      if (tied)
        v *=
          1 -
          (next.m === q.m ? o.dipSame : o.dip) *
            Math.exp(-(((end - x) / 0.036) ** 2))
      if (o.trem)
        v *= 1 - o.trem * (0.5 + 0.5 * Math.sin(TAU * tr * x + det * 40))
    }
    a += (v - a) * (v > a ? ka : kr)
    if (a < 0.02) p = q.m - (s > 0 ? o.scoop : 0)
    p += (q.m - p) * kg
    drift += gauss(r) * 0.02 - drift * 0.012
    vib += TAU * vr * dt
    shim += (gauss(r) - shim) * 0.03
    const on = smooth(0.16, 0.7, s) * depth
    P[c] = p + det + drift * o.drift + on * Math.sin(vib)
    A[c] = a * (1 + on * 0.25 * Math.sin(vib + 1) + shim * 0.5)
  }
  return { P, A }
}

const VOWEL = {
  S: {
    u: [
      [345, 60, 0],
      [750, 80, -13],
      [2700, 170, -34],
      [3800, 190, -38],
      [4950, 220, -54],
    ],
    a: [
      [830, 95, 0],
      [1200, 110, -5],
      [2900, 150, -20],
      [3850, 170, -22],
      [4950, 220, -40],
    ],
  },
  A: {
    u: [
      [330, 60, 0],
      [720, 80, -11],
      [2550, 170, -32],
      [3500, 190, -38],
      [4950, 220, -56],
    ],
    a: [
      [760, 90, 0],
      [1150, 105, -4],
      [2800, 150, -18],
      [3500, 170, -25],
      [4950, 220, -44],
    ],
  },
  T: {
    u: [
      [340, 60, 0],
      [640, 70, -14],
      [2700, 150, -26],
      [2950, 160, -24],
      [3300, 180, -34],
    ],
    a: [
      [640, 80, 0],
      [1080, 95, -5],
      [2650, 130, -11],
      [2900, 140, -12],
      [3250, 150, -24],
    ],
  },
  B: {
    u: [
      [330, 55, 0],
      [600, 75, -15],
      [2400, 140, -30],
      [2680, 150, -28],
      [2950, 160, -36],
    ],
    a: [
      [580, 75, 0],
      [1030, 90, -6],
      [2300, 125, -12],
      [2650, 135, -13],
      [2950, 150, -24],
    ],
  },
}

const seat = (i, n, from, to, spread) => {
  const m = n - 1
  if (i === 0)
    return { pan: (from + to) / 2, gain: 1.9 / Math.sqrt(n + 2), off: 0 }
  return {
    pan: lerp(from, to, m > 1 ? (i - 1) / (m - 1) : 0.8),
    gain: 0.88 / Math.sqrt(n + 2),
    off: (spread * (2 * (((i - 1) * (m % 3 ? 3 : 5)) % m) + 1 - m)) / m,
  }
}

const VOICE = {
  glide: 0.024,
  scoop: 0.35,
  att: 0.032,
  rel: 0.09,
  gap: 0.05,
  dip: 0.6,
  dipSame: 0.85,
  loose: 0.013,
  drift: 0.04,
  vib: 0.26,
  vibRate: 5.6,
  swell: 0.25,
  trem: 0,
}

function sing(L, R, notes, type, o, r, pan, gain) {
  const N = L.length
  const { P, A } = perform(notes, N / PR, PR, o, r)
  const F = VOWEL[type]
  const size = 1 + (r() - 0.5) * 0.09
  const oq = 0.6 + 0.12 * r()
  const y1 = new Float64Array(5)
  const y2 = new Float64Array(5)
  const b0 = new Float64Array(5)
  const a1 = new Float64Array(5)
  const a2 = new Float64Array(5)
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4)
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4)
  let ph = r()
  let low = 0
  let x1 = 0
  let x2 = 0
  for (let c = 0, k = 0; k < N; c++) {
    const aa = A[c]
    const da = (A[c + 1] - aa) / H
    if (aa < 2e-4 && A[c + 1] < 2e-4) {
      k += H
      continue
    }
    const f0 = hz(P[c])
    const f1 = hz(P[c + 1])
    const open = clamp(
      curve(o.vowel, k / PR / BLOCK) * (0.55 + 0.45 * Math.min(1, aa))
    )
    for (let j = 0, first = 0; j < 5; j++) {
      const u = F.u[j]
      const w = F.a[j]
      let fr = lerp(u[0], w[0], open) * size
      if (j === 0) first = fr = Math.max(fr, f0 * 1.04)
      else if (j === 1) fr = Math.max(fr, first * 1.3)
      const al = Math.tan((Math.PI * lerp(u[1], w[1], open) * 1.7) / PR)
      const g = 10 ** (lerp(u[2], w[2], open) / 20) * (1 + fr / 1400)
      b0[j] = (al / (1 + al)) * g * (j & 1 ? -1 : 1)
      a1[j] = (-2 * Math.cos((TAU * fr) / PR)) / (1 + al)
      a2[j] = (1 - al) / (1 + al)
    }
    const kt =
      1 - Math.exp((-TAU * lerp(1500, 5200, open * Math.min(1, aa))) / PR)
    for (let s = 0; s < H && k < N; s++, k++) {
      const inc = (f0 + ((f1 - f0) * s) / H) / PR
      ph += inc
      if (ph >= 1) ph -= 1
      const u = ph / oq
      let g = u < 1 ? u * (2 - 3 * u) : 0
      const t = (ph - oq) / inc
      if (t >= 0 && t < 1) g -= 0.5 * (1 - t) * (1 - t)
      else if (t < 0 && t > -1) g += 0.5 * (1 + t) * (1 + t)
      const was = low
      low += (g - low) * kt
      const x = low + (r() - 0.5) * (0.07 + (u < 1 ? 0.12 : 0))
      const d = x - x2
      let y = (low - was) * 0.26 + low * 0.16
      for (let j = 0; j < 5; j++) {
        const v = b0[j] * d - a1[j] * y1[j] - a2[j] * y2[j]
        y2[j] = y1[j]
        y1[j] = v
        y += v
      }
      x2 = x1
      x1 = x
      y *= aa + da * s
      L[k] += y * gl
      R[k] += y * gr
    }
  }
  return A
}

const BOW = {
  glide: 0.016,
  scoop: 0.12,
  att: 0.05,
  rel: 0.12,
  gap: 0.03,
  dip: 0.42,
  dipSame: 0.7,
  loose: 0.009,
  drift: 0.035,
  vib: 0.17,
  vibRate: 5.5,
  swell: 0.3,
  trem: 0,
  bright: 1,
}

function bow(L, R, notes, o, r, pan, gain) {
  const N = L.length
  const { P, A } = perform(notes, N / PR, PR, o, r)
  const gl = gain * (R ? Math.cos(((pan + 1) * Math.PI) / 4) : 1)
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4)
  let ph = r()
  let l1 = 0
  let l2 = 0
  let hp = 0
  let nz = 0
  for (let c = 0, k = 0; k < N; c++) {
    const aa = A[c]
    const da = (A[c + 1] - aa) / H
    if (aa < 2e-4 && A[c + 1] < 2e-4) {
      k += H
      continue
    }
    const f0 = hz(P[c])
    const f1 = hz(P[c + 1])
    const press = Math.min(1.2, aa)
    const kf =
      1 -
      Math.exp(
        (-TAU * Math.min(9000, 700 + f0 * 1.6 + 3600 * press * o.bright)) / PR
      )
    for (let s = 0; s < H && k < N; s++, k++) {
      const inc = (f0 + ((f1 - f0) * s) / H) / PR
      ph += inc
      if (ph >= 1) ph -= 1
      let v = 2 * ph - 1
      if (ph < inc) {
        const t = ph / inc
        v += (1 - t) * (1 - t)
      } else if (ph > 1 - inc) {
        const t = (ph - 1) / inc
        v -= (1 + t) * (1 + t)
      }
      nz += (r() - 0.5 - nz) * 0.5
      v += nz * (0.1 + 0.22 * ph * ph)
      l1 += (v - l1) * kf
      l2 += (l1 - l2) * kf
      hp += (l2 - hp) * 0.012
      const y = (l2 - hp) * (aa + da * s)
      L[k] += y * gl
      if (R) R[k] += y * gr
    }
  }
  return A
}

function eq(x, rate, type, f, q, db = 0) {
  const w = (TAU * f) / rate
  const c = Math.cos(w)
  const al = Math.sin(w) / (2 * q)
  const g = 10 ** (db / 40)
  let b0
  let b1
  let b2
  let a0
  let a1 = -2 * c
  let a2
  if (type === 'peak') {
    b0 = 1 + al * g
    b1 = a1
    b2 = 1 - al * g
    a0 = 1 + al / g
    a2 = 1 - al / g
  } else {
    const k = type === 'lp' ? 1 - c : 1 + c
    b0 = b2 = k / 2
    b1 = type === 'lp' ? k : -k
    a0 = 1 + al
    a2 = 1 - al
  }
  b0 /= a0
  b1 /= a0
  b2 /= a0
  a1 /= a0
  a2 /= a0
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1
    x1 = v
    y2 = y1
    y1 = y
    x[i] = y
  }
  return x
}

function level(ch, rate, rms) {
  const w = (rate / 20) | 0
  const e = []
  for (let i = 0; i + w <= ch[0].length; i += w) {
    let s = 0
    for (const c of ch) for (let k = i; k < i + w; k++) s += c[k] * c[k]
    e.push(s / w / ch.length)
  }
  e.sort((a, b) => b - a)
  const top = e.slice(0, Math.max(1, e.length >> 1))
  const g = rms / Math.sqrt(top.reduce((a, b) => a + b, 0) / top.length + 1e-12)
  const n = ch[0].length
  const f = Math.min(n >> 2, (rate * 0.12) | 0)
  for (const c of ch) {
    for (let i = 0; i < n; i++) c[i] *= g
    for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f
    for (let i = 0; i < 64; i++) c[i] *= i / 64
  }
  return ch
}

const TAIL = 0.75
const FULL = [0.8, 0.95, 1, 0.95, 0.8]
const ARC = [0.55, 0.8, 1, 0.85, 0.6]

const stereo = (len, rate) => [
  new Float32Array(Math.ceil(len * rate)),
  new Float32Array(Math.ceil(len * rate)),
]

function* section(out, n, from, to, gain, spread, play) {
  const own = stereo(BLOCK + TAIL, PR)
  const N = own[0].length
  const m = Math.ceil(N / H) + 1
  const plan = new Float32Array(m)
  const heard = new Float32Array(m)
  const k = 1 - Math.exp(-H / PR / 0.03)
  for (let i = 0; i < n; i++) {
    const q = seat(i, n, from, to, spread)
    const A = play(own, q)
    for (let c = 0; c < m; c++) plan[c] += A[c] / n
    yield
  }
  let e = 0
  let sp = 1e-9
  let sh = 1e-9
  for (let c = 0; c < m; c++) {
    let v = 0
    for (let i = c * H; i < Math.min(N, c * H + H); i++)
      v += own[0][i] ** 2 + own[1][i] ** 2
    e += (v / H - e) * k
    heard[Math.max(0, c - 14)] = Math.sqrt(e)
    sp += plan[c] ** 2
    sh += e
  }
  const ratio = Math.sqrt(sh / sp)
  let g = 1
  let was
  for (let c = 0; c < m; c++) {
    was = g
    g +=
      (Math.min(
        2,
        Math.max(
          0.55,
          Math.sqrt(
            (plan[c] * ratio + 1e-3 * ratio) / (heard[c] + 1e-3 * ratio)
          )
        )
      ) -
        g) *
      0.12
    for (let i = c * H, s = 0; s < H && i < N; s++, i++) {
      const v = (was + ((g - was) * s) / H) * gain
      out[0][i] += own[0][i] * v
      out[1][i] += own[1][i] * v
    }
  }
}

function* choir(seed, parts, o) {
  const r = rng(seed)
  const out = stereo(BLOCK + TAIL, PR)
  for (const [notes, type, n, from, to, gain = 1] of parts)
    yield* section(out, n, from, to, gain, 0.095, (b, q) =>
      sing(
        b[0],
        b[1],
        notes,
        type,
        { ...VOICE, ...o, off: q.off },
        r,
        q.pan,
        q.gain
      )
    )
  for (const c of out) {
    eq(c, PR, 'hp', 110, 0.7)
    eq(c, PR, 'peak', 3100, 1, 2)
    eq(c, PR, 'lp', 9000, 0.6)
  }
  return { rate: PR, ch: level(out, PR, 0.1) }
}

function* ensemble(seed, parts, o) {
  const r = rng(seed)
  const out = stereo(BLOCK + TAIL, PR)
  for (const [notes, n, from, to, gain = 1] of parts)
    yield* section(out, n, from, to, gain, 0.08, (b, q) =>
      bow(b[0], b[1], notes, { ...BOW, ...o, off: q.off }, r, q.pan, q.gain)
    )
  for (const c of out) {
    eq(c, PR, 'peak', 290, 2.2, 3)
    eq(c, PR, 'peak', 480, 2.5, 2.5)
    eq(c, PR, 'peak', 1500, 1, -3)
    eq(c, PR, 'peak', 2700, 1.1, 3.5)
    eq(c, PR, 'lp', 9500, 0.6)
  }
  return { rate: PR, ch: level(out, PR, 0.1) }
}

function* celloSolo(seed, notes, o) {
  const r = rng(seed)
  const x = new Float32Array(Math.ceil((BLOCK + TAIL) * PR))
  bow(
    x,
    null,
    notes,
    {
      ...BOW,
      glide: 0.034,
      loose: 0.006,
      vib: 0.21,
      vibRate: 5.1,
      dip: 0.4,
      bright: 0.72,
      ...o,
    },
    r,
    0,
    1
  )
  yield
  for (const [f, q, db] of [
    [102, 3, 4],
    [190, 3, 5],
    [235, 4, 3],
    [420, 2.5, 3],
    [900, 1.2, -5],
    [2100, 1.4, 3],
  ])
    eq(x, PR, 'peak', f, q, db)
  eq(x, PR, 'lp', 4800, 0.6)
  return { rate: PR, ch: level([x], PR, 0.1) }
}

function* flute(seed, notes, o) {
  const r = rng(seed)
  const n = Math.ceil((BLOCK + TAIL) * PR)
  const x = new Float32Array(n)
  const g = []
  for (const q of notes) {
    const prev = g.at(-1)
    const long = q.d >= 4
    if (long && prev && r() < 0.75)
      g.push(
        { t: q.t, d: 0.3, m: q.m },
        {
          t: q.t + 0.3,
          d: 0.32,
          m: q.m + ([2, 7, 9].includes(q.m % 12) ? 1 : 2),
        },
        { t: q.t + 0.62, d: q.d - 0.62, m: q.m }
      )
    else g.push({ ...q })
  }
  const { P, A } = perform(
    g,
    n / PR,
    PR,
    {
      ...VOICE,
      glide: 0.009,
      scoop: 0.45,
      att: 0.022,
      rel: 0.05,
      gap: 0.045,
      dip: 0.6,
      dipSame: 0.9,
      loose: 0.007,
      drift: 0.05,
      vib: 0.2,
      vibRate: 5.0,
      swell: 0.35,
      ...o,
    },
    r
  )
  let ph = 0
  let b1 = 0
  let b2 = 0
  let hiss = 0
  let wob = 0
  let was = 0
  for (let k = 0; k < n; k++) {
    const c = (k / H) | 0
    const u = k / H - c
    const f = hz(lerp(P[c], P[c + 1], u))
    const a = lerp(A[c], A[c + 1], u)
    if ((k & 1023) === 0) was = a
    ph += f / PR
    if (ph >= 1) ph -= 1
    const nz = r() - 0.5
    const w = 2 * Math.sin(Math.PI * Math.min(0.24, (f * 1.02) / PR))
    b2 += w * b1
    b1 += w * (nz - b2 - 0.35 * b1)
    hiss += (nz - hiss) * 0.35
    wob += (nz - wob) * 0.004
    const s = Math.sin(TAU * ph)
    const s2 = Math.sin(TAU * 2 * ph + 0.6)
    const s3 = Math.sin(TAU * 3 * ph + 1.1)
    const chiff = Math.max(0, a - was) * 1.6
    x[k] =
      a *
        (1 + wob * 2.2) *
        (s + (0.05 + 0.11 * a) * s2 + (0.05 + 0.05 * a) * s3) +
      a * (0.1 + chiff) * b1 * 1.3 +
      a * (0.05 + chiff * 0.4) * (nz - hiss)
  }
  yield
  return { rate: PR, ch: level([x], PR, 0.1) }
}

const S = (k, v, up = 0) => line(SCORE[k][v], up)

const J = {
  a: ARC,
  b: ARC,
  c: ARC,
  d: FULL,
  e: [0.7, 0.85, 0.95, 1, 0.9],
  f: [1, 0.95, 0.9, 0.8, 0.65],
  g: [0.65, 0.9, 0.75, 1, 0.85],
  h: [0.85, 0.8, 0.7, 0.55, 0.4],
}

const oo = [0.25, 0.35, 0.42, 0.36, 0.22]
const ah = [0.6, 0.75, 0.85, 0.8, 0.65]
const wide = [0.85, 1, 1, 1, 0.95]

const sop =
  (k, vowel, n = 7) =>
  () =>
    choir(11 + k.charCodeAt(), [[S(k, 'S'), 'S', n, -0.75, 0.15]], {
      dyn: J[k],
      vowel,
    })

const alt =
  (k, vowel, low = 'T') =>
  () =>
    choir(
      41 + k.charCodeAt(),
      [
        [S(k, 'A'), 'A', 5, -0.05, 0.8],
        ...(SCORE[k][low] ? [[S(k, low), 'A', 4, 0.2, 0.7, 0.8]] : []),
      ],
      { dyn: J[k], vowel }
    )

const str = (k, v1, v2, va, o) => () =>
  ensemble(
    71 + k.charCodeAt(),
    [
      [line(v1), 5, -0.8, -0.2, 0.9],
      [line(v2), 5, -0.35, 0.35],
      [line(va), 4, 0.1, 0.7],
    ],
    { dyn: J[k], bright: 0.7, att: 0.11, rel: 0.18, ...o }
  )

const vc = (k, notes) => () =>
  celloSolo(101 + k.charCodeAt(), line(notes), { dyn: J[k] })

const sp =
  (k, notes, dyn = J[k]) =>
  () =>
    flute(131 + k.charCodeAt(), line(notes), { dyn })

const TENOR_E = 'D4/6 E4/6 F4/2 Eb4/2 D4/2 G4/1 F4/1 Eb4/2 D4/2'
const TENOR_F = 'D4/2 Eb4/2 D4/1 C4/1 D4/6 Eb4/4 F4/1 Eb4/1 D4/6'
const TOP_F = 'G5/2 G5/1 G5/1 F5/1 Eb5/1 D5/4 C5/1 Bb4/1 C5/4 D5/1 C5/1 G4/6'

const PHRASES = {
  'strings.o': str('a', rep(OST, 4), 'D4/24', 'G3/12 Bb3/12'),
  'sopilka.o': sp('a', UP(rep(OST, 4))),
  'cello.b': vc('b', 'G3/6 F3/6 Eb3/6 D3/6'),
  'cello.c': vc('c', 'Eb3/6 D3/6 C3/6 G2/6'),
  'cello.a': vc('a', 'G2/9 D3/3 G3/6 F3/3 D3/3'),
  'cello.d': vc('d', 'Eb3/6 G2/6 C3/6 G2/4 A2/1 Bb2/1'),
  'cello.e': vc('e', 'D3/6 E3/6 F3/2 Eb3/2 D3/2 G3/1 F3/1 Eb3/2 D3/2'),
  'cello.f': vc('f', rep(LOW, 4)),
  'cello.g': vc('g', 'D3/6 C3/2 D3/4 D3/6 C3/2 D3/2 Eb3/2'),
  'cello.h': vc('h', 'F3/6 Eb3/6 D3/6 C3/6'),
  'altos.b': alt('b', oo),
  'altos.c': alt('c', oo),
  'altos.a': () =>
    choir(41, [[line('G4/9 F4/3 D4/12'), 'A', 5, -0.05, 0.8]], {
      dyn: ARC,
      vowel: oo,
    }),
  'altos.d': alt('d', ah),
  'altos.e': alt('e', ah),
  'altos.f': alt('f', ah),
  'altos.g': alt('g', ah),
  'altos.h': alt('h', oo),
  'sopranos.a': sop('a', oo),
  'sopranos.d': sop('d', ah),
  'sopranos.e': sop('e', ah),
  'sopranos.f': sop('f', wide),
  'sopranos.g': sop('g', ah),
  'sopranos.h': sop('h', oo),
  'strings.a': str('a', 'D5/24', 'G4/12 G4/12', 'Bb3/12 D4/12'),
  'strings.b': str('b', 'D5/12 Bb4/12', 'Bb4/12 G4/12', 'G4/6 F4/6 Eb4/6 D4/6'),
  'strings.c': str(
    'c',
    'Bb4/12 G4/12',
    'G4/6 F4/6 Eb4/6 D4/6',
    'Eb4/6 D4/6 C4/6 Bb3/6'
  ),
  'strings.d': str(
    'd',
    'Eb5/6 D5/6 C5/6 Bb4/6',
    'G4/12 G4/12',
    'C4/6 D4/6 Eb4/6 D4/6'
  ),
  'strings.e': str(
    'e',
    'D5/6 C5/6 D5/6 Bb4/6',
    'Bb4/6 G4/6 Bb4/6 G4/6',
    TENOR_E
  ),
  'strings.f': str('f', TOP_F, 'Bb4/6 G4/6 G4/6 Bb4/6', TENOR_F),
  'strings.g': str(
    'g',
    UP(RISE) + ' ' + RISE,
    'F#4/4 G4/2 E4/2 F#4/2 G4/2 F#4/4 G4/2 E4/2 F#4/2 G4/2',
    'A3/4 Bb3/2 C4/4 Bb3/2 A3/4 Bb3/2 C4/4 Bb3/2'
  ),
  'strings.h': str('h', 'D5/6 C5/6 F5/6 Eb5/6', 'Bb4/18 G4/6', 'G4/12 G4/12'),
  'sopilka.a': sp('a', '-/3 G5/1 A5/2 Bb5/4 A5/1 G5/1 D5/3 F5/1 G5/6 -/2'),
  'sopilka.b': sp('b', 'D6/4 C6/1 D6/1 Bb5/6 G5/4 A5/1 Bb5/1 A5/2 G5/3 -/1'),
  'sopilka.c': sp('c', 'G5/4 Bb5/2 D6/6 Eb6/2 D6/1 C6/3 Bb5/5 -/1'),
  'sopilka.d': sp(
    'd',
    'G5/4 Bb5/1 C6/1 D6/6 Eb6/2 D6/1 C6/1 Bb5/1 C6/1 D6/4 -/2'
  ),
  'sopilka.e': sp(
    'e',
    'Bb5/2 A5/1 Bb5/1 D6/2 C6/6 D6/2 C6/1 D6/1 F6/2 D6/4 -/2'
  ),
  'sopilka.f': sp(
    'f',
    'G6/3 G6/1 F6/1 Eb6/1 D6/4 C6/1 Bb5/1 C6/4 D6/1 C6/1 G5/5 -/1'
  ),
  'sopilka.g': sp('g', UP(rep(RISE, 2))),
  'sopilka.h': sp(
    'h',
    'D6/4 C6/1 Bb5/1 C6/6 D6/2 F6/2 D6/2 Eb6/2 D6/1 C6/1 -/2'
  ),
}

const FD = {
  L: [0.22, 0.4, 0.6, 0.85, 1.15],
  e: [1, 0.95, 0.95, 1, 1.05],
  f: [1.1, 1, 1, 0.95, 0.95],
  g: [0.85, 1, 0.85, 1.05, 1.1],
  d: [1, 0.95, 1, 1, 1.05],
  h: [1, 0.9, 0.8, 0.65, 0.5],
  k: [0.75, 0.65, 0.5, 0.42, 0.25],
  z: [0.5, 0.4, 0.28, 0.14, 0],
}

const TUTTI = { L: 'g', e: 'e', f: 'f', g: 'g', d: 'd', h: 'h', k: 'k' }

for (const [id, k] of Object.entries(TUTTI))
  PHRASES['choir.' + id] = () =>
    choir(
      200 + id.charCodeAt(),
      [
        [S(k, 'S'), 'S', 6, -0.7, 0.1, 1.1],
        [S(k, 'A'), 'A', 5, 0, 0.75, 0.95],
        [S(k, 'T'), 'T', 4, 0.15, 0.6, 0.85],
        [S(k, 'B'), 'B', 4, -0.45, 0.1, 0.9],
      ],
      {
        dyn: FD[id],
        vowel:
          id === 'L'
            ? [0.2, 0.4, 0.6, 0.8, 1]
            : 'hk'.includes(id)
              ? [0.8, 0.6, 0.45, 0.35, 0.2]
              : wide,
      }
    )

const BIG = {
  L: [
    UP(rep(RISE, 2)),
    'A4/4 Bb4/2 C5/4 Bb4/2 A4/4 Bb4/2 C5/6',
    'F#4/4 G4/2 E4/2 F#4/2 G4/2 F#4/4 G4/2 E4/2 F#4/4',
    'D3/24',
    'D2/24',
    0.55,
  ],
  e: [
    rep('D6/2 C6/1 D6/1 Bb5/2', 4),
    rep(OST, 4),
    TENOR_E,
    rep(beat4('G3'), 4),
    rep(beat4('G2'), 4),
  ],
  f: [UP(TOP_F), TOP_F, TENOR_F, rep(LOW, 4), rep('Bb2/2 A2/1 Bb2/1 G2/2', 4)],
  g: [
    UP(rep(RISE, 2)),
    rep(RISE, 2),
    rep(LOW, 4),
    'D3/24',
    'D2/6 D2/6 D2/6 D2/4 Eb2/2',
  ],
  d: [
    rep('Bb5/2 A5/1 Bb5/1 G5/2', 4),
    rep(beat4('G4'), 4),
    SCORE.d.T,
    SCORE.d.B,
    'Eb2/6 G2/6 C2/6 G2/6',
  ],
  h: [
    'D5/6 C5/6 F5/6 Eb5/6',
    'Bb4/18 G4/6',
    'G4/12 G4/12',
    SCORE.h.B,
    'F2/6 Eb2/6 D2/6 C2/6',
  ],
  k: ['D5/24', 'G4/24', `${rep(LOW, 3)} G3/6`, 'D3/24', 'G2/24'],
  z: ['D5/24', 'G4/24', 'D4/24', 'G3/24', 'G2/24'],
}

for (const [id, [v1, v2, va, cl, cb, trem = 0]] of Object.entries(BIG))
  PHRASES['tutti.' + id] = () =>
    ensemble(
      300 + id.charCodeAt(),
      [
        [line(v1), 5, -0.85, -0.2, 0.75],
        [line(v2), 5, -0.5, 0.3, 0.9],
        [line(va), 4, 0, 0.6, 0.9],
        [line(cl), 3, 0.25, 0.8, 1.1],
        [line(cb), 2, 0.1, 0.5, 1.15],
      ],
      { dyn: FD[id], bright: 0.95, trem, att: 'kz'.includes(id) ? 0.12 : 0.04 }
    )

function ring(x, rate, f, amp, tau, phase = 0, from = 0) {
  if (f > rate * 0.45) return
  const w = (TAU * f) / rate
  const d = Math.exp(-1 / (tau * rate))
  const k = 2 * d * Math.cos(w)
  const d2 = d * d
  let y2 = (amp * Math.sin(phase - w)) / d
  let y1 = amp * Math.sin(phase)
  const n = Math.min(x.length, (from + tau * rate * 9) | 0)
  const up = 48
  for (let i = from; i < n; i++) {
    const s = i - from
    x[i] += s < up ? (y1 * s) / up : y1
    const y = k * y1 - d2 * y2
    y2 = y1
    y1 = y
  }
}

function puff(
  x,
  rate,
  r,
  amp,
  tau,
  f,
  q = 0.7,
  type = 'lp',
  from = 0,
  att = 0.0006
) {
  const n = Math.min(x.length - from, (tau * rate * 8) | 0)
  const b = new Float32Array(n)
  for (let i = 0; i < n; i++)
    b[i] =
      (r() * 2 - 1) *
      Math.exp(-i / (tau * rate)) *
      Math.min(1, i / (att * rate))
  eq(b, rate, type, f, q)
  for (let i = 0; i < n; i++) x[from + i] += b[i] * amp
}

function peak(ch, rate, p, fade = 0.05) {
  let m = 1e-9
  let n = 0
  for (const c of ch) for (const v of c) m = Math.max(m, Math.abs(v))
  for (const c of ch) {
    let k = c.length - 1
    while (k > n && Math.abs(c[k]) < m * 0.0016) k--
    n = Math.max(n, k)
  }
  const f = (fade * rate) | 0
  n = Math.min(ch[0].length, Math.max(n, 2 * f))
  ch = ch.map(c => c.slice(0, n))
  for (const c of ch) {
    for (let i = 0; i < n; i++) c[i] *= p / m
    for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f
  }
  return { rate, ch }
}

const mono = (len, rate = SR) => new Float32Array((len * rate) | 0)

function musicbox(m) {
  const r = rng(m)
  const x = mono(2.7)
  const f = hz(m)
  const T = 1.15 * 2 ** ((79 - m) / 22)
  for (const [k, a, t] of [
    [1, 1, T],
    [1.0009, 0.32, T * 1.15],
    [2.004, 0.24, T * 0.5],
    [3.012, 0.12, T * 0.32],
    [4.03, 0.05, T * 0.2],
    [6.27, 0.2, 0.14],
    [11.2, 0.05, 0.04],
  ])
    ring(x, SR, f * k, a, t, r() * 0.4)
  for (const [k, a] of [
    [430, 0.06],
    [980, 0.05],
  ])
    ring(x, SR, k, a, 0.018, 0)
  puff(x, SR, r, 0.07, 0.0022, 5200, 0.8, 'hp')
  return peak([x], SR, 0.5, 0.2)
}

function dulcimer(m, long = 0) {
  const r = rng(m + 500)
  const f = hz(m)
  const T = 1.0 * 2 ** ((62 - m) / 20)
  const one = mono(2.1)
  const B = 0.00022
  for (const c of [-1.7, 0.3, 2.0])
    for (let n = 1; n < 26; n++) {
      const fn = f * n * Math.sqrt(1 + B * n * n)
      if (fn > 11000) break
      const a =
        (Math.abs(Math.sin(n * Math.PI * 0.127)) / n ** 0.75) *
        Math.exp(-fn / 3800)
      const t = T / (1 + (fn / 2300) ** 1.2)
      const u = fn * 2 ** (c / 1200)
      const p = r() * 0.6
      ring(one, SR, u, a * 0.75, t * 0.42, p)
      ring(one, SR, u, a * 0.3, t * 1.5, p)
    }
  for (const [k, a, t] of [
    [172, 0.24, 0.05],
    [318, 0.18, 0.035],
    [540, 0.12, 0.022],
  ])
    ring(one, SR, k, a, t)
  puff(one, SR, r, 0.35, 0.004, 2600, 0.7, 'lp')
  if (!long) return peak([one], SR, 0.5, 0.25)
  const x = mono(long + 1)
  for (let t = 0, i = 0; t < long; i++) {
    const g =
      (0.55 + 0.45 * Math.sin((Math.PI * t) / long)) *
      (i % 2 ? 0.8 : 1) *
      (0.85 + 0.3 * r())
    const o = (t * SR) | 0
    const n = Math.min(one.length, x.length - o)
    for (let k = 0; k < n; k++) x[o + k] += one[k] * g
    t += 0.076 + 0.012 * r()
  }
  return peak([x], SR, 0.4, 0.3)
}

function churchBell(m, len) {
  const r = rng(m + 900)
  const x = mono(len, PR)
  const f = hz(m)
  const T = len / 4.2
  const major = [10, 3].includes(m % 12) || m === 50 || m === 62
  const t3 = major ? 1.26 : 1.19
  for (const [k, a, t] of [
    [0.5, 0.42, 1.5],
    [1, 0.75, 1],
    [t3, major ? 0.3 : 0.5, 0.85],
    [1.5, 0.2, 0.6],
    [2, 1, 0.5],
    [2.51, 0.28, 0.3],
    [2.66, 0.2, 0.26],
    [3.01, 0.55, 0.25],
    [4.17, 0.42, 0.16],
    [5.43, 0.3, 0.1],
    [6.79, 0.13, 0.06],
    [8.2, 0.08, 0.04],
  ]) {
    const b = 0.25 + r() * 0.5
    ring(x, PR, f * k, a * 0.62, T * t, r() * TAU)
    ring(x, PR, f * k + b, a * 0.38, T * t * 0.94, r() * TAU)
  }
  puff(x, PR, r, 0.5, 0.012, 2400, 0.8, 'lp')
  return peak([x], PR, 0.6, len * 0.3)
}

function drum(m, len, roll = 0) {
  const r = rng(m)
  const one = mono(len, PR)
  const f = hz(m)
  let ph = 0
  for (let i = 0; i < one.length; i++) {
    const t = i / PR
    ph += (TAU * f * (1 + 0.035 * Math.exp(-t / 0.035))) / PR
    one[i] =
      Math.min(1, i / 40) *
      (Math.sin(ph) * Math.exp(-t / 0.75) +
        0.55 * Math.sin(ph * 1.504) * Math.exp(-t / 0.5) +
        0.3 * Math.sin(ph * 1.99) * Math.exp(-t / 0.35) +
        0.16 * Math.sin(ph * 2.44) * Math.exp(-t / 0.22) +
        0.35 * Math.sin(ph * 0.85) * Math.exp(-t / 0.09))
  }
  puff(one, PR, r, 0.7, 0.016, 900, 0.7, 'lp')
  if (!roll) return peak([one], PR, 0.7, 0.3)
  const x = mono(roll + 0.6, PR)
  for (let t = 0; t < roll; t += 0.062 + 0.008 * r()) {
    const g = 0.08 + 0.92 * (t / roll) ** 2.2
    const o = (t * PR) | 0
    const n = Math.min(one.length, x.length - o)
    for (let k = 0; k < n; k++) x[o + k] += one[k] * g * (0.85 + 0.3 * r())
  }
  return peak([x], PR, 0.7, 0.55)
}

function cymbal() {
  const r = rng(77)
  const ch = stereo(2 * BAR + 4, PR)
  const at = 2 * BAR
  for (const x of ch) {
    for (let i = 0; i < x.length; i++) {
      const t = i / PR
      x[i] =
        (r() * 2 - 1) *
        (t < at
          ? 0.3 * (t / at) ** 3
          : Math.exp(-(t - at) / 0.9) * 0.8 + 0.5 * Math.exp(-(t - at) / 0.12))
    }
    eq(x, PR, 'hp', 2600, 0.6)
    eq(x, PR, 'peak', 5200, 1, 5)
    eq(x, PR, 'lp', 9500, 0.6)
    for (let j = 0; j < 26; j++)
      ring(
        x,
        PR,
        2500 * (1 + 2.6 * r()),
        0.02,
        0.8 + r(),
        r() * 6,
        (at * PR) | 0
      )
  }
  return peak(ch, PR, 0.5, 0.8)
}

function boom() {
  const r = rng(5)
  const x = mono(3.4, PR)
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / PR
    ph += (TAU * (36 + 46 * Math.exp(-t / 0.09))) / PR
    x[i] = Math.sin(ph) * Math.exp(-t / 0.55) * Math.min(1, i / 60)
  }
  puff(x, PR, r, 0.9, 0.25, 160, 0.7)
  puff(x, PR, r, 0.4, 0.02, 1200, 0.7)
  return peak([x], PR, 0.8, 0.5)
}

function chime(m) {
  const x = mono(1.6)
  const f = hz(m)
  const r = rng(m)
  for (const [k, a, t] of [
    [1, 1, 0.42],
    [1.004, 0.4, 0.5],
    [2.76, 0.3, 0.16],
    [5.4, 0.12, 0.05],
  ])
    ring(x, SR, f * k, a, t, r())
  return peak([x], SR, 0.4, 0.3)
}

function burst(v) {
  const r = rng(v * 31 + 7)
  const x = mono(3, PR)
  puff(x, PR, r, 0.9, 0.018 + v * 0.006, 2600, 0.5, 'lp')
  puff(x, PR, r, 3.4, 0.15, 520 - v * 70, 0.6)
  puff(x, PR, r, 2.6, 0.5, 210, 0.6, 'lp', 0, 0.004)
  let ph = 0
  for (let i = 0; i < PR * 1.6; i++) {
    const t = i / PR
    ph += (TAU * (38 + (64 - v * 8) * Math.exp(-t / 0.07))) / PR
    x[i] += Math.sin(ph) * Math.exp(-t / 0.3) * 0.6 * Math.min(1, i / 50)
  }
  return peak([x], PR, 0.8, 0.5)
}

function launch(v) {
  const r = rng(v + 60)
  const x = mono(1.5, PR)
  puff(x, PR, r, 1.2, 0.05, 300, 0.7)
  ring(x, PR, 62, 0.8, 0.09)
  let b1 = 0
  let b2 = 0
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / PR
    const f = 700 + 1500 * smooth(0, 1.2, t) + v * 200
    const a = smooth(0.02, 0.18, t) * Math.exp(-t / 0.55)
    const w = 2 * Math.sin((Math.PI * f) / PR)
    b2 += w * b1
    b1 += w * (r() * 2 - 1 - b2 - 0.25 * b1)
    ph += (TAU * (f * 0.8 + 25 * Math.sin(t * 60))) / PR
    x[i] += a * (b1 * 0.12 + Math.sin(ph) * 0.02)
  }
  return peak([x], PR, 0.6, 0.3)
}

function crackle() {
  const r = rng(8)
  const x = mono(2.6, PR)
  for (let i = 0; i < 130; i++) {
    const t = 0.12 + (1.9 * (r() + r())) / 2
    puff(
      x,
      PR,
      r,
      (0.25 + 0.75 * r() ** 2) * (1.15 - t / 2.4),
      0.0016 + 0.003 * r(),
      1500 + 3200 * r(),
      0.8,
      'hp',
      (t * PR) | 0,
      0.0004
    )
  }
  eq(x, PR, 'lp', 8000, 0.7)
  return peak([x], PR, 0.6, 0.2)
}

function willow() {
  const r = rng(9)
  const x = mono(3.4, PR)
  let fl = 1
  for (let i = 0; i < x.length; i++) {
    const t = i / PR
    if (i % 160 === 0) fl += (0.4 + 1.2 * r() - fl) * 0.3
    x[i] = (r() * 2 - 1) * smooth(0, 0.35, t) * Math.exp(-t / 0.95) * fl * 0.5
  }
  eq(x, PR, 'hp', 2400, 0.6)
  eq(x, PR, 'lp', 8500, 0.6)
  for (let i = 0; i < 46; i++)
    puff(
      x,
      PR,
      r,
      0.35 * r(),
      0.002,
      2500,
      0.8,
      'hp',
      ((0.3 + 2.4 * r()) * PR) | 0,
      0.0004
    )
  return peak([x], PR, 0.5, 0.6)
}

function tick() {
  const r = rng(3)
  const x = mono(0.3)
  ring(x, SR, 1180, 0.6, 0.012)
  ring(x, SR, 640, 0.6, 0.02)
  ring(x, SR, 2650, 0.3, 0.006)
  puff(x, SR, r, 0.3, 0.002, 3000, 0.7, 'lp')
  return peak([x], SR, 0.5, 0.05)
}

function noise() {
  const ch = stereo(6, PR)
  const r = rng(1)
  for (const x of ch) {
    const n = x.length
    const f = (PR * 0.4) | 0
    const y = new Float32Array(n + f)
    let a = 0
    let b = 0
    let c = 0
    for (let i = 0; i < y.length; i++) {
      const w = r() * 2 - 1
      a = 0.997 * a + w * 0.0555
      b = 0.963 * b + w * 0.0751
      c = 0.57 * c + w * 0.1538
      y[i] = (a + b + c + w * 0.05) * 0.5
    }
    for (let i = 0; i < n; i++)
      x[i] =
        i < f ? y[i] * Math.sqrt(i / f) + y[n + i] * Math.sqrt(1 - i / f) : y[i]
  }
  return { rate: PR, ch }
}

function shimmer() {
  const len = 8
  const ch = stereo(len, PR)
  const n = ch[0].length
  const r = rng(2)
  for (const m of ['G5', 'D6', 'G6', 'A6', 'Bb6', 'D7', 'G7', 'D8'].map(midi))
    for (let j = 0; j < 2; j++) {
      const w = (TAU * (Math.round(hz(m) * len) + j)) / n
      const v = (TAU * (1 + ((r() * 3) | 0))) / n
      const p = r() * TAU
      const q = r() * TAU
      const g = 440 / hz(m)
      const cw = Math.cos(w)
      const sw = Math.sin(w)
      const cv = Math.cos(v)
      const sv = Math.sin(v)
      const c3 = Math.cos(1.3)
      const s3 = Math.sin(1.3)
      let s = Math.sin(p)
      let c = Math.cos(p)
      let a = Math.sin(q)
      let b = Math.cos(q)
      let t
      for (let i = 0; i < n; i++) {
        const e = 0.5 + 0.5 * a
        ch[0][i] += s * g * e
        ch[1][i] += (s * c3 + c * s3) * g * (1 - e * 0.8)
        t = s * cw + c * sw
        c = c * cw - s * sw
        s = t
        t = a * cv + b * sv
        b = b * cv - a * sv
        a = t
      }
    }
  for (const c of ch) {
    let m = 0
    for (const v of c) m = Math.max(m, Math.abs(v))
    for (let i = 0; i < n; i++) c[i] *= 0.3 / m
  }
  return { rate: PR, ch }
}

function reverb() {
  const len = 4.3
  const ch = stereo(len, SR)
  const r = rng(4)
  const RT = [3.6, 4.0, 2.9, 1.5]
  const cut = [260, 1100, 3600]
  for (const x of ch) {
    const s = [0, 0, 0]
    const k = cut.map(f => 1 - Math.exp((-TAU * f) / SR))
    for (let i = 0; i < x.length; i++) {
      const t = i / SR
      const w = gauss(r)
      for (let j = 0; j < 3; j++) s[j] += (w - s[j]) * k[j]
      const b = [s[0] * 0.7, s[1] - s[0], s[2] - s[1], (w - s[2]) * 0.6]
      let v = 0
      for (let j = 0; j < 4; j++) v += b[j] * Math.exp((-6.9 * t) / RT[j])
      x[i] = v * smooth(0, 0.05, t) * 0.5
    }
    for (let j = 0; j < 12; j++) {
      const at = ((0.007 + 0.085 * ((j + r()) / 12) ** 1.3) * SR) | 0
      const g = 1.6 * Math.exp(-j * 0.16) * (r() < 0.5 ? -1 : 1)
      for (let i = 0; i < 24; i++) x[at + i] += g * Math.exp(-i / 5) * 0.4
    }
    eq(x, SR, 'hp', 110, 0.7)
  }
  let e = 0
  for (const x of ch) for (const v of x) e += v * v
  e = Math.sqrt(e / 2)
  const n = ch[0].length
  const f = (SR * 0.4) | 0
  for (const x of ch) {
    for (let i = 0; i < n; i++) x[i] /= e
    for (let i = 0; i < f; i++) x[n - 1 - i] *= i / f
  }
  return { rate: SR, ch }
}

const SETS = {
  box: [60, 64, 67, 70, 73, 76, 79, 82, 85, 88, 91, 94, 97],
  dul: [50, 53, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84],
  bell: [43, 50, 55, 58, 62, 67, 70, 74, 79],
  roll: [70, 74],
  glass: [91, 98, 103],
  timp: [43],
}

const BELL_LEN = {
  43: 9,
  50: 8,
  55: 7.5,
  58: 6.5,
  62: 6,
  67: 5,
  70: 4.4,
  74: 4,
  79: 3.4,
}

const one = (f, ...a) =>
  function* () {
    yield
    return f(...a)
  }

const JOBS = { ir: one(reverb), noise: one(noise), shimmer: one(shimmer) }
for (const m of SETS.box) JOBS['box' + m] = one(musicbox, m)
for (const m of SETS.glass) JOBS['glass' + m] = one(chime, m)
for (const m of SETS.dul) JOBS['dul' + m] = one(dulcimer, m)
for (const m of SETS.bell) JOBS['bell' + m] = one(churchBell, m, BELL_LEN[m])
for (const m of SETS.roll) JOBS['roll' + m] = one(dulcimer, m, 2 * BAR)

Object.assign(
  JOBS,
  {
    tick: one(tick),
    launch0: one(launch, 0),
    launch1: one(launch, 1),
    burst0: one(burst, 0),
    burst1: one(burst, 1),
    burst2: one(burst, 2),
    crackle: one(crackle),
    willow: one(willow),
  },
  PHRASES,
  {
    timp43: one(drum, 43, 2.4),
    drumroll: one(drum, 38, 2.4, 2 * BAR),
    cymbal: one(cymbal),
    boom: one(boom),
  }
)

const FIRST = Object.keys(JOBS).slice(
  0,
  3 + SETS.box.length + SETS.glass.length
)

const renderSample = id => {
  const g = JOBS[id]()
  for (;;) {
    const s = g.next()
    if (s.done) return s.value
  }
}

const inWorker = 'WorkerGlobalScope' in self

if (inWorker)
  self.onmessage = ({ data }) => {
    for (const id of data) {
      const s = renderSample(id)
      self.postMessage(
        { id, ...s },
        s.ch.map(c => c.buffer)
      )
    }
  }

let shared = null

function loadBank(createWorker) {
  if (shared) return shared
  const buffers = new Map()
  const waiting = []
  const ids = Object.keys(JOBS)
  const bank = {
    get: id => buffers.get(id),
    get done() {
      return buffers.size === ids.length
    },
    ready: list =>
      new Promise(f => {
        waiting.push([list, f])
        check()
      }),
  }
  const check = () => {
    for (let i = waiting.length; i--;)
      if (waiting[i][0].every(id => buffers.has(id)))
        waiting.splice(i, 1)[0][1]()
  }
  const put = (id, { rate, ch }) => {
    if (buffers.has(id)) return
    const b = new AudioBuffer({
      numberOfChannels: ch.length,
      length: ch[0].length,
      sampleRate: rate,
    })
    ch.forEach((c, i) => b.copyToChannel(c, i))
    buffers.set(id, b)
    check()
  }
  let slicing = false
  let heard = false
  const slices = async () => {
    if (slicing) return
    slicing = true
    for (const id of ids) {
      if (buffers.has(id)) continue
      const g = JOBS[id]()
      let s
      do {
        s = g.next()
        await new Promise(f => setTimeout(f, 4))
      } while (!s.done)
      put(id, s.value)
    }
  }
  try {
    const w = createWorker()
    w.onmessage = ({ data }) => {
      heard = true
      put(data.id, data)
      if (bank.done) w.terminate()
    }
    w.onerror = e => {
      e.preventDefault?.()
      w.terminate()
      slices()
    }
    w.postMessage(ids)
    setTimeout(() => {
      if (!heard) slices()
    }, 6000)
  } catch {
    slices()
  }
  return (shared = bank)
}

const FORTE = 1.35

const NAMES = [
  'musicbox',
  'tsymbaly',
  'cello',
  'strings',
  'altos',
  'sopilka',
  'sopranos',
  'bells',
]

const FORM = 'abcdefghabcdefgh'
const FORM_ALONE = 'abhabh'
const FIN = 'Lefgdefghkz'

const PLAYS = {
  cello: '0111111110111111',
  strings: '0011011101111111',
  altos: '0111101101111110',
  sopilka: '1001010101000110',
  sopranos: '0001111011011111',
  musicbox: '1111101111011111',
  tsymbaly: '0111110111111110',
  bells: '1111111111111111',
}

const MIX = {
  musicbox: [0.135, 0.36, 0],
  tsymbaly: [0.52, 0.26, 0],
  cello: [0.5, 0.3, 0.22],
  strings: [0.32, 0.42, 0],
  altos: [0.36, 0.5, 0],
  sopilka: [0.36, 0.46, -0.2],
  sopranos: [0.36, 0.5, 0],
  bells: [0.28, 0.42, 0],
  choir: [0.62, 0.42, 0],
  tutti: [0.5, 0.3, 0],
  tune: [0.064, 0.7, 0],
  perc: [0.34, 0.24, 0],
  fx: [0.23, 0.6, 0],
}

const LOUD = {
  a: 0.75,
  b: 0.82,
  c: 0.86,
  d: 0.95,
  e: 1,
  f: 1.1,
  g: 0.95,
  h: 0.78,
}

const LOUD_FIN = [0.55, 0.9, 1.02, 0.74, 0.8, 0.98, 1.22, 0.88, 0.6, 0.38, 0.28]
const O5 = UP(OST)
const O6 = UP(OST, 2)
const BASS_BD = 'G4/6 F4/6 Eb4/6 D4/6'

const CALL = 'D6/2 C6/1 D6/1 Bb5/2'
const ANSWER = 'D6/2 C6/1 D6/1 G5/2'

const BOX = {
  a: [`${O5} ${O5} -/6 ${O5}`, '-/12 D5/3 G5/3 -/6'],
  b: [rep(O5, 4), BASS_BD],
  c: [`-/6 ${O5} -/6 ${O5}`, 'Eb5/6 D5/6 C5/6 G4/6'],
  d: [rep(O5, 4), 'Eb5/6 D5/6 C5/6 D5/6'],
  e: [rep(CALL, 4), 'G4/6 G4/6 G4/6 G4/6'],
  f: [UP(TOP_F), 'G4/3 D5/3 G4/3 D5/3 C5/3 Eb5/3 G4/3 D5/3'],
  g: [UP(rep(RISE, 2)), 'D4/6 A4/4 G4/2 D4/6 A4/4 G4/2'],
  h: [`${O5} ${O5} -/6 Bb5/3 G5/3`, 'F4/6 Eb4/6 D4/6 C4/6'],
  k: [`-/18 ${ANSWER}`, 'G4/12 D5/12'],
  z: [`-/6 ${ANSWER} -/12`, '-/18 G6/6'],
  a2: [`Bb5/6 A5/3 Bb5/3 G5/6 ${O6}`, 'G4/12 D5/12'],
  c2: [`${O5} -/6 ${O5} -/6`, 'Eb5/3 G5/3 D5/3 F5/3 C5/3 Eb5/3 Bb4/3 D5/3'],
  h2: [`${O5} -/6 ${O6} -/6`, 'F4/6 Eb4/6 D4/6 C4/6'],
}

const TUNE = {
  a: [rep(O5, 4)],
  b: [rep(O5, 4), BASS_BD],
  c: [`${O5} ${O5} -/6 ${O5}`],
  d: [`${O5} -/6 ${O5} -/6`],
  e: [`${CALL} -/6 ${CALL} -/6`],
  h: [`${CALL} -/6 ${ANSWER} -/6`, 'G4/12 D4/12'],
  a2: [`${O5} ${O6} ${O5} -/6`],
  b2: [`-/6 ${O5} -/6 ${O5}`, BASS_BD],
}

const TUNE_UNDER_VOICES = [1, 0.7, 0.45]

const STRUM = {
  hem: '0..3.2',
  arp: '023432',
  alt: '032431',
  wide: '0.2.43',
}

const DUL = {
  a: 'hem',
  b: 'arp',
  c: 'hem',
  d: 'ost',
  e: 'trem',
  f: 'arp',
  g: 'rise',
  h: 'wide',
  k: 'wide',
  z: '',
}

class Band {
  constructor(ctx, bank) {
    this.ctx = ctx
    this.bank = bank
    this.rnd = rng(20270101)
    this.step = 0
    this.origin = 0
    this.fin = null
    this.want = new Set()
    this.on = {}
    this.alone = true
    this.tune = 0
    this.now = {}
    this.shots = []
    const g = (v, to) => {
      const n = ctx.createGain()
      n.gain.value = v
      if (to) n.connect(to)
      return n
    }
    const f = (type, freq, q, to) => {
      const n = ctx.createBiquadFilter()
      n.type = type
      n.frequency.value = freq
      n.Q.value = q
      n.connect(to)
      return n
    }
    this.out = g(1, ctx.destination)
    const n = 2048
    const c = new Float32Array(n + 1)
    for (let i = 0; i <= n; i++) {
      const x = ((i / n) * 2 - 1) * 2
      const a = Math.abs(x)
      const k = 0.62
      const top = 0.875
      c[i] =
        Math.sign(x) *
        (a < k ? a : k + (top - k) * Math.tanh((a - k) / (top - k)))
    }
    const shape = ctx.createWaveShaper()
    shape.curve = c
    shape.connect(this.out)
    this.meter = ctx.createAnalyser()
    this.meter.fftSize = 1024
    shape.connect(this.meter)
    this.wave = new Float32Array(1024)
    const comp = (thr, knee, ratio, att, rel, to) => {
      const d = ctx.createDynamicsCompressor()
      d.threshold.value = thr
      d.knee.value = knee
      d.ratio.value = ratio
      d.attack.value = att
      d.release.value = rel
      d.connect(to)
      return d
    }
    this.lim = comp(-8, 4, 12, 0.002, 0.16, g(0.52, shape))
    this.sum = g(1, this.lim)
    this.few = g(0.42 * 1.4, this.sum)
    this.glue = comp(-20, 14, 2.2, 0.025, 0.28, this.few)
    const air = f('highshelf', 2800, 0.7, this.glue)
    air.gain.value = 4.5
    this.music = g(1, f('highpass', 34, 0.7, air))
    this.room = ctx.createConvolver()
    this.room.normalize = false
    this.room.connect(g(1, this.music))
    const pre = ctx.createDelay(0.1)
    pre.delayTime.value = 0.024
    pre.connect(this.room)
    this.send = g(1, pre)
    this.bus = {}
    for (const [name, [gain, send, pan]] of Object.entries(MIX)) {
      const b = g(NAMES.includes(name) ? 0 : 1)
      let to = b
      if (pan) {
        const p = ctx.createStereoPanner()
        p.pan.value = pan
        b.connect(p)
        to = p
      }
      const dry = g(gain, this.music)
      to.connect(dry)
      to.connect(g(send * gain, this.send))
      this.bus[name] = { in: b }
    }
    for (const [name, w] of [
      ['musicbox', 0.45],
      ['tsymbaly', 0.5],
      ['bells', 0.55],
    ])
      this.bus[name].side = [-w, w].map(x => {
        const p = ctx.createStereoPanner()
        p.pan.value = x
        p.connect(this.bus[name].in)
        return p
      })
    this.tunePan = ctx.createStereoPanner()
    this.tunePan.connect(this.bus.tune.in)
    this.bus.tune.side = [this.tunePan]
    const buf = (id, to, rate = 1) => {
      const s = ctx.createBufferSource()
      s.buffer = bank.get(id)
      s.loop = true
      s.playbackRate.value = rate
      s.connect(to)
      return s
    }
    this.wind = g(0, this.sum)
    this.windTone = f('bandpass', 320, 0.8, this.wind)
    this.howl = g(0, this.sum)
    this.howlTone = f('bandpass', 620, 7, this.howl)
    this.frost = g(0, this.sum)
    this.wingPan = ctx.createStereoPanner()
    this.wingPan.connect(this.sum)
    this.wing = g(0, this.wingPan)
    this.wingTone = f('bandpass', 700, 0.9, this.wing)
    this.snow = g(0, this.wingPan)
    const crisp = f('highpass', 3800, 0.6, this.snow)
    this.sky = g(0.9, f('highpass', 75, 0.7, this.sum))
    const echo = ctx.createDelay(2)
    const back = f('lowpass', 850, 0.5, g(0.3, this.sky))
    const loop = g(0.42, echo)
    echo.delayTime.value = 0.73
    echo.connect(back)
    back.connect(loop)
    this.echo = g(1, echo)
    this.echo.connect(g(0.35, this.send))
    this.loops = [
      buf('noise', this.windTone),
      buf('noise', this.howlTone, 0.83),
      buf('shimmer', this.frost),
      buf('noise', this.wingTone, 1.31),
    ]
    this.loops[3].connect(crisp)
  }
  start(t) {
    this.t0 = t
    this.room.buffer = this.bank.get('ir')
    this.loops.forEach((s, i) => s.start(t, i * 1.3))
    this.gust = t
  }
  time(step) {
    return this.t0 + step * E
  }

  hit(set, m, t, vel, bus, side) {
    const near = SETS[set].reduce((a, b) =>
      Math.abs(b - m) < Math.abs(a - m) ? b : a
    )
    this.shot(
      set + near,
      t,
      vel,
      this.bus[bus].side?.[side] ?? this.bus[bus].in,
      2 ** ((m - near) / 12)
    )
  }
  shot(id, t, vel, to, rate = 1) {
    const b = this.bank.get(id)
    if (!b || vel < 0.004) return
    const s = this.ctx.createBufferSource()
    const g = this.ctx.createGain()
    s.buffer = b
    s.playbackRate.value = rate
    g.gain.value = vel
    s.connect(g)
    g.connect(to)
    s.onended = () => g.disconnect()
    s.start(Math.max(t, this.ctx.currentTime))
  }
  phrase(slot, id, bus, t, offset, vel = 1) {
    const cur = this.now[slot]
    if (cur?.id === id && cur.end > t + 0.05) return
    if (cur && cur.end > t + 0.05) this.hush(slot, t)
    const b = this.bank.get(id)
    if (!b) return
    const s = this.ctx.createBufferSource()
    const g = this.ctx.createGain()
    s.buffer = b
    s.connect(g)
    g.connect(this.bus[bus].in)
    if (offset > 0) {
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vel, t + 0.12)
    } else g.gain.value = vel
    s.onended = () => g.disconnect()
    s.start(t, offset)
    this.now[slot] = { id, s, g, end: t + BLOCK - offset }
  }
  hush(slot, t, tau = 0.09) {
    const c = this.now[slot]
    if (!c) return
    c.g.gain.setTargetAtTime(0, t, tau)
    try {
      c.s.stop(t + tau * 8)
    } catch {}
    this.now[slot] = null
  }

  place(step) {
    const f = this.fin
    const over = f && step >= f.to
    if (f && step >= f.from && !over) {
      const k = step - f.from
      const block = (k / 24) | 0
      return {
        fin: true,
        block,
        sec: FIN[block],
        bar: ((k % 24) / 6) | 0,
        e: k % 24,
      }
    }
    const form = this.alone ? FORM_ALONE : FORM
    const k = Math.max(0, step - (over ? f.to : this.origin))
    const block = ((k / 24) | 0) % form.length
    return {
      fin: false,
      block,
      sec: form[block],
      bar: ((k % 24) / 6) | 0,
      e: k % 24,
      twice: block >= form.length / 2,
    }
  }
  chordAt(step) {
    const p = this.place(step)
    return CHORD[p.sec][p.bar]
  }
  playing(v, p, step) {
    if (!this.on[v]) return false
    if (p.fin) return true
    if (step - this.on[v].step < 48 || this.want.size <= 2)
      return (
        this.want.size === 1 ||
        p.sec !== 'a' ||
        !'strings altos'.includes(v) ||
        step - this.on[v].step < 48
      )
    return PLAYS[v][p.block] === '1'
  }

  tick(horizon) {
    const now = this.ctx.currentTime
    while (this.time(this.step) < now - 0.02) this.step++
    while (this.time(this.step) < now + horizon) this.play(this.step++)
    this.weather(now)
  }
  play(step) {
    if (this.fin && step >= this.fin.to) {
      this.origin = this.fin.to
      this.fin = null
    }
    if (step % 6 === 0 && !this.fin) this.switchForm(step)
    const t = this.time(step)
    const p = this.place(step)
    if (step % 6 === 0) this.barLine(step, t, p)
    const box = this.playing('musicbox', p, step)
    const dul = this.playing('tsymbaly', p, step)
    if (box) this.playBox(p, t)
    if (dul) this.playDulcimer(p, t)
    if (this.on.bells) this.playBells(p, t, step)
    if (p.fin) this.playFinale(p, t)
    if (this.tune && step >= this.origin) this.playTune(p, t)
  }
  switchForm(step) {
    const alone = !this.want.size
    if (alone === this.alone) return
    const { sec, e } = this.place(step)
    this.origin = alone ? step + 6 : step - FORM.indexOf(sec) * 24 - e
    this.alone = alone
  }
  barLine(step, t, p) {
    for (const v of NAMES) {
      const g = this.bus[v].in.gain
      const go = this.want.has(v) || p.fin
      if (go && !this.on[v]) {
        this.on[v] = { step }
        g.cancelScheduledValues(t)
        const takesOver = v === 'musicbox' && this.tune
        g.setValueAtTime(p.fin || takesOver ? 0.5 : 0.1, t - 0.01)
        g.linearRampToValueAtTime(1, t + 2 * BAR)
      } else if (!go && this.on[v]) {
        this.on[v] = null
        g.cancelScheduledValues(t)
        g.setTargetAtTime(0, t, BAR / 3)
        this.hush(v, t + BAR, 0.2)
      }
    }
    this.few.gain.setTargetAtTime(
      0.42 * (p.fin ? 1 : lerp(1.4, 1, clamp((this.want.size - 1) / 5))),
      t,
      1.2
    )
    this.tune =
      p.fin || this.want.has('musicbox')
        ? 0
        : (TUNE_UNDER_VOICES[this.want.size] ?? 0)
    this.bus.tune.in.gain.setTargetAtTime(this.tune, t, BAR / 3)
    const off = p.bar * BAR
    if (p.fin) {
      if (p.block === 0 && p.bar === 0) {
        for (const v of ['cello', 'strings', 'altos', 'sopranos', 'sopilka'])
          this.hush(v, t, 0.25)
        const m = this.music.gain
        m.cancelScheduledValues(t)
        m.setValueAtTime(1, t)
        m.linearRampToValueAtTime(FORTE, t + BLOCK)
        m.setValueAtTime(FORTE, t + 8 * BLOCK)
        m.linearRampToValueAtTime(1, t + 10 * BLOCK)
      }
      const have = this.bank.get('choir.' + p.sec)
      if (have || p.sec === 'z') {
        if (have)
          this.phrase(
            'choir',
            'choir.' + p.sec,
            'choir',
            t,
            off,
            LOUD_FIN[p.block]
          )
        this.phrase(
          'tutti',
          'tutti.' + p.sec,
          'tutti',
          t,
          off,
          LOUD_FIN[p.block]
        )
      } else
        for (const v of ['strings', 'altos', 'sopranos', 'cello'])
          this.phrase(
            v,
            `${v}.${{ L: 'g', k: 'h' }[p.sec] ?? p.sec}`,
            v,
            t,
            off
          )
      if ('efg'.includes(p.sec))
        this.phrase('sopilka', 'sopilka.' + p.sec, 'sopilka', t, off)
      return
    }
    for (const v of ['cello', 'strings', 'altos', 'sopilka', 'sopranos'])
      if (this.playing(v, p, step)) {
        let id = `${v}.${p.sec}`
        if (v === 'sopranos' && 'bc'.includes(p.sec)) id = 'sopranos.a'
        if (this.want.size === 1 && 'abdh'.includes(p.sec))
          id =
            {
              cello: 'cello.f',
              altos: 'altos.e',
              strings: 'strings.o',
              sopilka: 'sopilka.o',
            }[v] ?? id
        this.phrase(v, id, v, t, off, LOUD[p.sec])
      }
  }
  playTune(p, t) {
    const part = (p.twice && TUNES[p.sec + '2']) || TUNES[p.sec]
    if (!part) return
    const [upper, lower = []] = part
    const swell = 0.84 + 0.16 * Math.sin((Math.PI * (p.e + 2)) / 28)
    const r = this.rnd
    for (const q of upper)
      if (q.t === p.e) {
        const at = t + (r() - 0.5) * 0.014
        const v = swell * (q.t % 6 === 0 ? 1 : 0.74) * (0.86 + 0.28 * r())
        this.hit('box', q.m, at, v, 'tune', 0)
        this.hit('glass', q.m + 12, at, v * 0.3, 'tune', 0)
      }
    if (!this.alone) return
    for (const q of lower)
      if (q.t === p.e)
        this.hit(
          'box',
          q.m,
          t + 0.008 + r() * 0.012,
          swell * 0.62 * (0.9 + 0.2 * r()),
          'tune',
          0
        )
  }
  playBox(p, t) {
    const alone = this.want.size < 3
    const key =
      p.twice && BOX[p.sec + '2'] ? p.sec + '2' : p.sec === 'L' ? 'g' : p.sec
    const [rh, lh] = BOXES[key]
    const swell = 0.72 + 0.28 * Math.sin((Math.PI * (p.e + 2)) / 28)
    const hi = (p.fin ? 'edgL' : p.twice ? 'bd' : '').includes(p.sec) ? 12 : 0
    const r = this.rnd
    for (const q of rh)
      if (q.t === p.e)
        this.hit(
          'box',
          q.m + hi,
          t + (r() - 0.5) * 0.014,
          swell *
            (q.t % 6 === 0 ? 1 : 0.74) *
            (0.86 + 0.28 * r()) *
            (hi ? 0.62 : 0.85),
          'musicbox',
          q.m > 81 ? 1 : 0
        )
    for (const q of lh)
      if (q.t === p.e)
        this.hit(
          'box',
          q.m,
          t + 0.008 + r() * 0.012,
          swell * (alone ? 0.62 : 0.42) * (0.9 + 0.2 * r()),
          'musicbox',
          0
        )
  }
  playDulcimer(p, t) {
    const r = this.rnd
    const e = p.e % 6
    const ch = CHORD[p.sec][p.bar]
    const swell =
      (0.7 + 0.3 * Math.sin((Math.PI * (p.e + 3)) / 30)) * (p.fin ? 1.15 : 1)
    const side = m => (m < 64 ? 0 : 1)
    const style =
      this.want.size === 1 && 'abdh'.includes(p.sec)
        ? 'ost'
        : p.fin && 'efd'.includes(p.sec)
          ? 'arp'
          : p.sec === 'L'
            ? 'rise'
            : DUL[p.sec]
    const one = (m, v, dt = 0) =>
      this.hit(
        'dul',
        m,
        t + dt + (r() - 0.5) * 0.012,
        v * swell * (0.84 + 0.32 * r()),
        'tsymbaly',
        side(m)
      )
    if (style === 'ost' || style === 'rise') {
      for (const q of style === 'ost' ? DUL_OST : DUL_RISE)
        if (q.t === p.e) {
          one(q.m, 0.62)
          if (q.d === 2) one(q.m, 0.38, 0.062)
        }
      if (e === 0) one(ch[0], 0.6)
      if (e === 3) one(ch[1], 0.4)
      return
    }
    if (style === 'trem') {
      if (p.e === 0 || p.e === 12)
        this.hit('roll', 74, t, 0.5 * swell, 'tsymbaly', 1)
      if (p.e === 6 || p.e === 18) one(p.e === 6 ? 72 : 70, 0.5)
      if (e === 0) one(ch[0], 0.6)
      if (e === 2 || e === 4) one(ch[e === 2 ? 1 : 2], 0.4)
      return
    }
    const c = STRUM[p.twice && style === 'arp' ? 'alt' : style]?.[e]
    if (c && c !== '.') {
      one(ch[+c], e === 0 ? 0.62 : 0.42)
      if (e === 0 && r() < 0.35) one(ch[3], 0.26, 0.05)
    }
  }
  playBells(p, t, step) {
    const e = p.e % 6
    const r = this.rnd
    const ring1 = (m, v, side) =>
      this.hit(
        'bell',
        m,
        t + (r() - 0.5) * 0.02,
        v * (0.9 + 0.2 * r()),
        'bells',
        side
      )
    if (p.fin) {
      const s = p.sec
      const loud = s === 'h' ? 0.75 : s === 'k' ? 0.6 : s === 'z' ? 0.4 : 1
      const dom = s === 'g' || s === 'L'
      if (s === 'L') {
        if (e === 0) ring1(dom ? 62 : 67, 0.25 + p.bar * 0.12, p.bar & 1)
        return
      }
      if (e === 0 && p.bar % 2 === 0) ring1(dom ? 50 : 43, 1.15 * loud)
      if (e === 0 && p.bar % 2 === 1) ring1(dom ? 62 : 55, 0.8 * loud, 0)
      if ('efdk'.includes(s) && (e === 0 || e === 3))
        ring1(e === 0 ? 70 : p.bar % 2 ? 67 : 74, 0.42 * loud, e ? 1 : 0)
      if (s === 'z' && p.e === 12) ring1(67, 0.35, 1)
      return
    }
    if (e !== 0) return
    const fresh = this.on.bells.step === step
    if (fresh) ring1(p.sec === 'g' ? 50 : 55, 0.9)
    else if (p.bar === 0) ring1(p.sec === 'g' ? 50 : 55, 0.62)
    if (p.block % 2 === 1 || this.want.size <= 2)
      ring1(CHORD[p.sec][p.bar][[3, 2, 4, 2][p.bar]], 0.34, p.bar & 1)
    else if (p.bar === 2) ring1(p.sec === 'g' ? 62 : 67, 0.42, 1)
  }
  playFinale(p, t) {
    const e = p.e % 6
    const s = p.sec
    const to = this.bus.perc.in
    const tp = (m, v, dt = 0) =>
      this.shot('timp43', t + dt, v, to, 2 ** ((m - 43) / 12))
    const root = { g: 38, d: [39, 43, 36, 43][p.bar] }[s] ?? 43
    if (s === 'L') {
      if (p.e === 12) {
        this.shot('drumroll', t, 0.9, to)
        this.shot('cymbal', t, 0.8, to)
      }
      return
    }
    if ('efgd'.includes(s)) {
      if (e === 0) tp(root, p.bar === 0 ? 1 : 0.7)
      if (p.bar === 3 && (e === 2 || e === 3 || e === 4))
        tp(root === 38 ? 38 : 38, 0.5)
      if (e === 0 && p.bar === 0)
        this.shot('boom', t, s === 'e' || s === 'f' ? 1 : 0.55, to)
      if (p.bar === 2 && e === 0 && (s === 'g' || s === 'd'))
        this.shot('cymbal', t, 0.5, to)
    }
    if (s === 'h' && e === 0) tp([41, 39, 38, 36][p.bar], 0.55 - p.bar * 0.1)
    if (s === 'k' && p.e === 0) {
      tp(43, 0.5)
      this.shot('boom', t, 0.4, to)
    }
  }

  weather(now) {
    if (now < this.gust) return
    const r = this.rnd
    const d = 2 + 3 * r()
    const g = r()
    this.gust = now + d
    const quiet = this.want.size > 4 || this.fin ? 0.6 : 1
    this.wind.gain.setTargetAtTime((0.05 + 0.06 * g) * quiet, now, d * 0.5)
    this.windTone.frequency.setTargetAtTime(230 + 260 * g, now, d * 0.5)
    this.howl.gain.setTargetAtTime((0.008 + 0.03 * g * g) * quiet, now, d * 0.6)
    this.howlTone.frequency.setTargetAtTime(480 + 420 * g, now, d * 0.7)
    this.frost.gain.setTargetAtTime(0.01 + 0.008 * r(), now, d)
  }
  awaken(name) {
    const now = this.ctx.currentTime
    const r = this.rnd
    const to = 'fx'
    const s = Math.ceil((now + 0.03 - this.t0) / E)
    const low = this.chordAt(s)[0]
    let m = 54
    this.hit('dul', low < 50 ? low + 12 : low, this.time(s), 0.7, to)
    if (name === 'bells') this.hit('bell', 55, this.time(s), 0.8, to)
    for (let i = 0; i < 10; i++) {
      const ch = this.chordAt(s + (i >> 1)).map(x => x % 12)
      do m++
      while (!ch.includes(m % 12))
      const t = this.time(s + i / 2) + i * i * 0.0012
      const v = 0.45 + 0.05 * i
      this.hit('dul', m, t, v * (0.9 + 0.2 * r()), to)
      if (i > 2) this.hit('box', m + 12, t + 0.012, v * 0.6, to)
      if (i > 6) this.hit('glass', m + 24, t + 0.1, 0.22, to)
    }
  }
  finale() {
    const from = Math.ceil((this.step - this.origin) / 6) * 6 + this.origin
    this.fin = { from, to: from + FIN.length * 24 }
    return {
      hitAt:
        this.time(from + 24) -
        this.ctx.currentTime +
        (this.ctx.outputLatency || 0),
    }
  }
  cancel() {
    const t = this.ctx.currentTime
    const m = this.music.gain
    this.fin = null
    this.origin = Math.ceil(this.step / 6) * 6
    for (const v of ['choir', 'tutti', 'sopilka']) this.hush(v, t, 0.3)
    m.cancelScheduledValues(t)
    m.setTargetAtTime(1, t, 0.4)
  }
  bird(speed, press, pan) {
    const now = this.ctx.currentTime
    if (now < (this.birdAt ?? 0)) return
    this.birdAt = now + 0.03
    const v = clamp(speed)
    const beat = 1 + 0.45 * Math.sin(TAU * (4.5 + 3 * v) * now)
    const set = (p, x, tau) => p.setTargetAtTime(x, now, tau)
    set(this.wing.gain, 0.14 * v ** 1.6 * beat, 0.04)
    set(this.wingTone.frequency, 380 + 1500 * v, 0.1)
    for (const p of [this.wingPan, this.tunePan])
      set(p.pan, clamp(pan, -1, 1) * 0.8, 0.08)
    const draw = clamp(press) * smooth(0.02, 0.35, v)
    set(this.snow.gain, 0.05 * draw, 0.06)
    if (draw > 0.15 && now >= (this.chimeAt ?? 0)) {
      const r = this.rnd
      const s = Math.ceil(((now + 0.02 - this.t0) / E) * 2) / 2
      const ch = this.chordAt(Math.floor(s))
      const m = ch[1 + ((r() * 4) | 0)] + 24 + (r() < 0.35 ? 12 : 0)
      this.chimeAt = this.time(s) + E * (r() < 0.5 * v + 0.2 ? 0.4 : 0.9)
      this.hit(
        'glass',
        m,
        this.time(s) + r() * 0.01,
        (0.1 + 0.16 * r()) * draw,
        'fx'
      )
    }
  }
  firework(kind, dist, pan) {
    const now = this.ctx.currentTime
    const r = this.rnd
    this.shots = this.shots.filter(t => t > now)
    if (this.shots.length > (kind === 'burst' ? 14 : 9)) return
    const id = {
      launch: 'launch' + ((r() * 2) | 0),
      burst: 'burst' + ((r() * 3) | 0),
      crackle: 'crackle',
      willow: 'willow',
    }[kind]
    const b = this.bank.get(id)
    if (!b) return
    const t = now + Math.min(0.6, dist / 343)
    const near = clamp(135 / Math.max(dist, 30), 0.4, 1.5)
    const s = this.ctx.createBufferSource()
    const g = this.ctx.createGain()
    const p = this.ctx.createStereoPanner()
    const air = this.ctx.createBiquadFilter()
    s.buffer = b
    s.playbackRate.value = 0.86 + 0.28 * r()
    air.frequency.value = 1600 + 7000 * near * near
    air.Q.value = 0.4
    p.pan.value = clamp(pan, -1, 1) * 0.85
    g.gain.value =
      { launch: 0.28, burst: 0.95, crackle: 0.85, willow: 0.7 }[kind] *
      near *
      (0.8 + 0.4 * r())
    s.connect(air)
    air.connect(g)
    g.connect(p)
    p.connect(this.sky)
    p.connect(this.echo)
    s.onended = () => p.disconnect()
    s.start(t)
    this.shots.push(t + (kind === 'burst' ? 1.2 : 0.9))
  }
  clock() {
    const t = this.ctx.currentTime + 0.01
    this.shot('tick', t, 0.5, this.bus.fx.in)
    this.shot('bell43', t, 0.75, this.bus.fx.in)
  }
}

export function createAudio(createWorker) {
  let ctx = null
  let band = null
  let asleep = false
  let muted = false
  let running = false
  let smoothLevel = 0
  let levelAt = 0
  let ready = null
  let timer = 0
  const want = new Set()
  const bank = loadBank(createWorker)
  const birth = performance.now()
  const wait = ms => new Promise(f => setTimeout(f, ms))
  const tick = () => {
    if (ctx.state === 'running') band.tick(document.hidden ? 1.6 : 0.2)
  }
  const fade = (v, s) => {
    const g = band.out.gain
    const t = ctx.currentTime
    g.cancelScheduledValues(t)
    g.setTargetAtTime(v, t, s)
  }
  return {
    prepare() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext
        try {
          ctx = new AC({ sampleRate: SR, latencyHint: 'balanced' })
        } catch {
          ctx = new AC()
        }
        ready = bank.ready(FIRST).then(() => {
          band = new Band(ctx, bank)
        })
      }
      return ready
    },
    async start() {
      this.prepare()
      ctx.resume()
      if (running) return
      const go = ready.then(() => {
        if (running) return
        band.want = want
        band.start(ctx.currentTime + 0.06)
        if (muted) fade(0, 0.01)
        running = true
        band.tick(BAR)
        timer = setInterval(tick, 25)
      })
      await Promise.race([go, wait(1500)])
    },
    get running() {
      return running && ctx.state === 'running'
    },
    get context() {
      return ctx
    },
    get muted() {
      return muted
    },
    setMuted(m) {
      muted = !!m
      if (band) fade(muted ? 0 : 1, 0.12)
    },
    setVoice(name, on) {
      if (NAMES.includes(name)) on ? want.add(name) : want.delete(name)
      if (band?.fin && want.size === 0) band.cancel()
    },
    awaken(name) {
      if (running) band.awaken(name)
    },
    finale() {
      return running ? band.finale() : { hitAt: 5 }
    },
    bird(speed01, press01, pan) {
      if (running && ctx.state === 'running') band.bird(speed01, press01, pan)
    },
    firework(kind, distance, pan) {
      if (running && ctx.state === 'running') band.firework(kind, distance, pan)
    },
    clock() {
      if (running) band.clock()
    },
    beat() {
      const t = running
        ? Math.max(0, ctx.currentTime - band.t0 - (ctx.outputLatency || 0))
        : (performance.now() - birth) / 1000
      const q = t / (2 * E)
      return { bar: (q / 3) | 0, beat: (q | 0) % 3, phase: q % 1, t }
    },
    level() {
      const now = performance.now()
      if (!running || now - levelAt < 25) return smoothLevel
      const dt = Math.min(0.2, (now - levelAt) / 1000)
      levelAt = now
      band.meter.getFloatTimeDomainData(band.wave)
      let e = 0
      for (const v of band.wave) e += v * v
      const x = clamp(Math.sqrt(e / band.wave.length) * 5)
      smoothLevel +=
        (x - smoothLevel) * (1 - Math.exp(-dt / (x > smoothLevel ? 0.05 : 0.3)))
      return smoothLevel
    },
    suspend() {
      if (!running) return
      asleep = true
      fade(0, 0.02)
      setTimeout(() => {
        if (asleep) ctx.suspend()
      }, 120)
    },
    resume() {
      asleep = false
      if (running) ctx.resume().then(() => fade(muted ? 0 : 1, 0.25))
    },
    close() {
      clearInterval(timer)
      running = false
      ctx?.close()
    },
  }
}

const BOXES = Object.fromEntries(
  Object.entries(BOX).map(([k, v]) => [k, v.map(s => line(s))])
)

const TUNES = Object.fromEntries(
  Object.entries(TUNE).map(([k, v]) => [k, v.map(s => line(s))])
)

const DUL_OST = line(rep(OST, 4))
const DUL_RISE = line(rep(RISE, 2))
