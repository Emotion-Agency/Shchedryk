import { BLEND } from './gpu.js'
import { v3, clamp, lerp, damp, smoothstep } from './math.js'
import { HUTS, CHURCH, TREE, terrainH } from './world.js'

const TAU = Math.PI * 2
const POSE_FLOATS = 100
const LIFE = 1.7
const POINTS = 128
const RIBBONS = 3

const BODY = [
  [0.462, 0.001, 0.001, 0.01],
  [0.45, 0.009, 0.005, 0.011],
  [0.432, 0.019, 0.01, 0.012],
  [0.414, 0.03, 0.018, 0.014],
  [0.396, 0.045, 0.033, 0.017],
  [0.37, 0.059, 0.049, 0.02],
  [0.332, 0.069, 0.061, 0.021],
  [0.288, 0.072, 0.066, 0.018],
  [0.24, 0.074, 0.07, 0.012],
  [0.185, 0.081, 0.078, 0.004],
  [0.115, 0.088, 0.085, -0.003],
  [0.03, 0.089, 0.085, -0.006],
  [-0.065, 0.08, 0.074, -0.004],
  [-0.16, 0.062, 0.054, 0.001],
  [-0.25, 0.043, 0.033, 0.005],
  [-0.33, 0.029, 0.017, 0.007],
  [-0.4, 0.018, 0.007, 0.007],
  [-0.425, 0.001, 0.001, 0.007],
]

function buildMesh() {
  const v = []
  const idx = []
  let n = 0
  const vert = (a, b, c) => {
    v.push(...a, ...b, ...c)
    return n++
  }
  const grid = (rows, cols, base, flip) => {
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const p = base + i * (cols + 1) + j
        const q = p + cols + 1
        flip
          ? idx.push(p, p + 1, q, p + 1, q + 1, q)
          : idx.push(p, q, p + 1, p + 1, q, q + 1)
      }
  }
  {
    const R = 52
    const S = 28
    const ring = t => {
      const f = clamp(t, 0, 0.99999) * (BODY.length - 1)
      const i = Math.floor(f)
      const u = f - i
      const k = j => BODY[clamp(j, 0, BODY.length - 1)]
      return [0, 1, 2, 3].map(c => {
        const a = k(i - 1)[c]
        const b = k(i)[c]
        const d = k(i + 1)[c]
        const e = k(i + 2)[c]
        return (
          b +
          0.5 *
            u *
            (d -
              a +
              u * (2 * a - 5 * b + 4 * d - e + u * (3 * (b - d) + e - a)))
        )
      })
    }
    const at = (t, a) => {
      const r = ring(t)
      return [
        Math.cos(a) * Math.max(r[1], 0.0005),
        Math.sin(a) * Math.max(r[2], 0.0005) + r[3],
        r[0],
      ]
    }
    const base = n
    for (let i = 0; i <= R; i++)
      for (let j = 0; j <= S; j++) {
        const t = i / R
        const a = (j / S) * TAU
        const p = at(t, a)
        const du = v3.sub(at(t + 0.004, a), at(t - 0.004, a))
        const da = v3.sub(at(t, a + 0.02), at(t, a - 0.02))
        vert(
          [...p, smoothstep(0.17, 0.3, p[2])],
          [...v3.norm(v3.cross(du, da)), 0],
          [0, 0, 0, 0]
        )
      }
    grid(R, S, base)
  }
  const chord = x =>
    x < 1 ? lerp(0.145, 0.105, x) : lerp(0.105, 0.006, (x - 1) ** 0.8)
  const thick = x =>
    x < 1 ? lerp(0.06, 0.034, x) : lerp(0.034, 0.004, (x - 1) ** 0.7)
  for (const side of [1, -1]) {
    {
      const R = 30
      const S = 14
      const base = n
      for (let i = 0; i <= R; i++)
        for (let j = 0; j <= S; j++) {
          const x = (i / R) * 2
          const a = (j / S) * TAU
          const c = 0.5 - 0.5 * Math.cos(a)
          const h = Math.sin(a) * (1 - 0.55 * c) * 0.5
          vert(
            [x, 0, 0, side],
            [
              c * chord(x) - 0.018,
              h * thick(x) - c * c * 0.012,
              -Math.cos(a) * 0.8,
              Math.sin(a) + 0.15,
            ],
            [1, c, 0, 0]
          )
        }
      grid(R, S, base, side < 0)
    }
    const feather = (kind, shape, x, len, width, curve, layer) => {
      const R = 12
      const base = n
      const seed = Math.random()
      for (let i = 0; i <= R; i++) {
        const u = 1 - (1 - i / R) ** 1.35
        for (let j = 0; j < 3; j++)
          vert(
            [u, j - 1, x, side],
            [len, width, curve, layer],
            [kind, shape, seed, 0]
          )
      }
      grid(R, 2, base, side < 0)
    }
    for (let i = 0; i < 10; i++) {
      const k = i / 9
      feather(
        2,
        0,
        lerp(1.02, 1.8, k),
        lerp(0.245, 0.69, k ** 0.95) - (i === 9 ? 0.012 : 0),
        lerp(0.096, 0.076, k),
        lerp(0.05, 0.19, k),
        -k * 0.018 - 0.006
      )
    }
    for (let i = 0; i < 11; i++) {
      const k = i / 10
      feather(
        2,
        1,
        lerp(0.06, 0.95, k),
        lerp(0.195, 0.232, k),
        0.088,
        0.03,
        0.006 - k * 0.012
      )
    }
    for (let i = 0; i < 19; i++) {
      const k = i / 18
      const x =
        i < 11 ? lerp(0.06, 0.95, i / 10) : lerp(1.02, 1.8, (i - 11) / 9)
      feather(
        2,
        2,
        x,
        lerp(0.112, 0.095, k),
        lerp(0.08, 0.056, k),
        0.02,
        0.026 - k * 0.018
      )
    }
    const tail = [0.2, 0.222, 0.255, 0.3, 0.37, 0.74]
    for (let i = 0; i < 6; i++)
      feather(
        3,
        i === 5 ? 3 : 1,
        i,
        tail[i],
        i === 5 ? 0.06 : 0.066,
        i === 5 ? 0.05 : 0.01,
        -i * 0.0022
      )
  }
  return { v: new Float32Array(v), i: new Uint32Array(idx) }
}

function writePose(o, b, time, size) {
  const sp = v3.len(b.vel)
  const dir = b.dir ?? (sp > 0.3 ? v3.mul(b.vel, 1 / sp) : [0, 0, 1])
  const beat = b.beat ?? 0
  const land = b.land ?? 0
  const tuck = b.tuck ?? 0
  const flare = b.flare ?? 0
  const ph = b.flap ?? 0
  const yaw = Math.atan2(dir[0], dir[2])
  const pit = Math.asin(clamp(dir[1], -1, 1)) + (b.lift ?? 0)
  const cp = Math.cos(pit)
  const Z = [Math.sin(yaw) * cp, Math.sin(pit), Math.cos(yaw) * cp]
  const X0 = [Math.cos(yaw), 0, -Math.sin(yaw)]
  const Y0 = v3.cross(Z, X0)
  const bank = b.bank ?? 0
  const Y1 = v3.add(v3.mul(Y0, Math.cos(bank)), v3.mul(X0, Math.sin(bank)))
  const X = v3.mul(v3.cross(Y1, Z), size)
  const Y = v3.mul(Y1, size)
  const bob = -Math.cos(ph - 0.5) * 0.045 * beat * (1 - land)
  const pos = v3.mad(b.pos, Y, bob)
  const c = b.col
  const s = b.sway ?? [0, 0]
  const h = b.head ?? [0, 0]
  o.set(
    [
      ...pos,
      b.level,
      ...X,
      time,
      ...Y,
      beat,
      ...v3.mul(Z, size),
      land,
      h[0],
      h[1],
      lerp(0.17, 0.66, b.fan ?? 0),
      lerp(0.02, -0.55, flare) + (b.tailLift ?? 0),
      s[0],
      s[1],
      Math.sin(ph) * beat * 0.1 + 0.045 * (1 - land),
      0,
      ...c,
      0,
    ],
    0
  )
  const world = p =>
    [0, 1, 2].map(i => pos[i] + X[i] * p[0] + Y[i] * p[1] + Z[i] * size * p[2])
  const tips = []
  const down = 0.5 + 0.5 * Math.sin(ph)
  const up = (0.5 - 0.5 * Math.sin(ph)) ** 2 * beat
  const fold = clamp(up * 0.62 + tuck * 0.55)
  const e1 = 0.1 + beat * (0.66 * Math.cos(ph) + 0.06) + flare * 0.22
  const e2 = e1 - 0.13 + beat * (0.46 * Math.cos(ph - 1.05)) - up * 0.22
  const tw1 = flare * 0.55 - beat * 0.1 * Math.sin(ph)
  const tw2 = tw1 - beat * 0.34 * Math.sin(ph - 0.3)
  ;[1, -1].forEach((side, k) => {
    const rot = (p, e, tw) => {
      const y = p[1] * Math.cos(tw) - p[2] * Math.sin(tw)
      const z = p[1] * Math.sin(tw) + p[2] * Math.cos(tw)
      return [
        (p[0] * Math.cos(e) - y * Math.sin(e)) * side,
        p[0] * Math.sin(e) + y * Math.cos(e),
        z,
      ]
    }
    const flat = a => [Math.cos(a), 0, -Math.sin(a)]
    const S = [0.05 * side, 0.046, 0.165]
    const a10 = 0.74 - 0.24 * down * beat - 0.3 * flare + 0.66 * fold
    const W = v3.add(
      S,
      rot(v3.mul(flat(-0.36 + 0.62 * fold), 0.4 * (1 - 0.28 * fold)), e1, tw1)
    )
    const H = v3.add(W, rot(v3.mul(flat(0.2 + 0.9 * fold), 0.19), e2, tw2))
    const d10 = rot(flat(a10), e2, tw2)
    const free = {
      p: [S, W, H, v3.mad(H, d10, 0.16)],
      d: [
        rot(flat(1.62), e1, tw1),
        rot(flat(1.42 + 0.2 * fold), (e1 + e2) / 2, (tw1 + tw2) / 2),
        d10,
      ],
      n: [rot([0, 1, 0], e1, tw1), rot([0, 1, 0], e2, tw2)],
    }
    const m = (x, y, z) => [x * side, y, z]
    const hd = v3.norm(m(-0.07, -0.025, -1))
    const hH = m(0.093, 0.052, 0.085)
    const shut = {
      p: [
        m(0.076, 0.06, 0.175),
        m(0.097, 0.034, 0.262),
        hH,
        v3.mad(hH, hd, 0.16),
      ],
      d: [m(-0.02, 0.02, -1), m(-0.05, -0.1, -1), hd],
      n: [m(0.8, 0.6, 0), m(0.8, 0.6, 0)],
    }
    const q = smoothstep(0, 1, land)
    const P = free.p.map((a, i) => v3.lerp(a, shut.p[i], q))
    const D = free.d.map((a, i) => v3.norm(v3.lerp(a, shut.d[i], q)))
    const N = free.n.map((a, i) => v3.norm(v3.lerp(a, shut.n[i], q)))
    let f = 28 + k * 36
    for (const a of [...P, ...D, ...N]) {
      o.set(a, f)
      f += 4
    }
    const back = v3.mul(v3.cross(N[1], D[2]), side)
    tips.push(
      world(v3.add(v3.mad(P[2], D[2], 0.67), v3.mul(back, 0.13 * (1 - q))))
    )
  })
  tips.push(world([s[0] * 0.3, 0.007 + lerp(0.02, -0.55, flare) * 0.3, -0.72]))
  return tips
}

const POSE_WGSL = `
struct Wing {
  p: array<vec4f, 4>,
  d: array<vec4f, 3>,
  n: array<vec4f, 2>
};

struct Pose {
  pos: vec3f,
  level: f32,
  X: vec3f,
  time: f32,
  Y: vec3f,
  beat: f32,
  Z: vec3f,
  land: f32,
  head: vec2f,
  fan: f32,
  tailPitch: f32,
  sway: vec2f,
  flex: f32,
  pad: f32,
  col: vec4f,
  wing: array<Wing, 2>
};

@group(1) @binding(0) var<uniform> P: Pose;
`

const BIRD_WGSL = `${POSE_WGSL}

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec4f,
  @location(3) lp: vec3f,
  @location(4) ln: vec3f,
  @location(5) @interpolate(flat) k: vec4f
};

struct Spot {
  p: vec3f,
  t: vec3f
};

fn arm(w: u32, x: f32) -> Spot {
  let a = P.wing[w].p[0].xyz;
  let b = P.wing[w].p[1].xyz;
  let c = P.wing[w].p[2].xyz;
  let d = P.wing[w].p[3].xyz;
  var s: Spot;
  if (x < 1.0) {
    s.p = a * (1.0 - x) * (1.0 - x) + b * x * (2.0 - 1.5 * x) + c * 0.5 * x * x;
    s.t = -2.0 * (1.0 - x) * a + (2.0 - 3.0 * x) * b + x * c;
  } else {
    let y = 2.0 - x;
    s.p = d * (1.0 - y) * (1.0 - y) + c * y * (2.0 - 1.5 * y) + b * 0.5 * y * y;
    s.t = 2.0 * (1.0 - y) * d - (2.0 - 3.0 * y) * c - y * b;
  }
  s.t = normalize(s.t);
  return s;
}

fn halfWidth(shape: f32, u: f32) -> f32 {
  let root = mix(0.45, 1.0, smoothstep(0.0, 0.3, u));
  if (shape < 0.5) {
    return root * pow(max(1.0 - pow(u, 5.0), 0.0), 0.8);
  }
  if (shape < 2.5) {
    return root * sqrt(max(1.0 - pow(u, 5.0), 0.0));
  }
  return root * mix(1.0, 0.26, smoothstep(0.22, 0.66, u)) * pow(max(1.0 - pow(u, 5.0), 0.0), 0.6);
}

@vertex fn vs(@location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f) -> VOut {
  var p = a.xyz;
  var n = b.xyz;
  var o: VOut;
  o.k = c;
  o.uv = vec4f(0.0);
  o.lp = p;
  o.ln = n;
  var side = vec3f(0.0);
  var half = 0.0;
  let w = u32(a.w < 0.0);
  if (c.x < 0.5) {
    let cy = cos(P.head.x * a.w);
    let sy = sin(P.head.x * a.w);
    let cx = cos(P.head.y * a.w);
    let sx = sin(P.head.y * a.w);
    let o0 = vec3f(0.0, 0.01, 0.22);
    var q = p - o0;
    q = vec3f(q.x, q.y * cx + q.z * sx, q.z * cx - q.y * sx);
    p = vec3f(q.x * cy + q.z * sy, q.y, q.z * cy - q.x * sy) + o0;
    n = vec3f(n.x, n.y * cx + n.z * sx, n.z * cx - n.y * sx);
    n = vec3f(n.x * cy + n.z * sy, n.y, n.z * cy - n.x * sy);
  } else if (c.x < 1.5) {
    let s = arm(w, a.x);
    let nn = normalize(mix(P.wing[w].n[0].xyz, P.wing[w].n[1].xyz, smoothstep(0.3, 1.3, a.x)));
    let back = normalize(cross(nn, s.t)) * a.w;
    let up = normalize(cross(s.t, back)) * a.w;
    p = s.p + back * b.x + up * b.y;
    n = normalize(back * b.z + up * b.w);
    o.uv = vec4f(c.y, 0.0, 0.1, a.x * 0.5);
  } else {
    var root: vec3f;
    var d: vec3f;
    var nn: vec3f;
    var span = 0.0;
    let u = a.x;
    if (c.x < 2.5) {
      let x = a.z;
      let s = arm(w, x);
      nn = normalize(mix(P.wing[w].n[0].xyz, P.wing[w].n[1].xyz, smoothstep(0.3, 1.3, x)));
      if (x < 1.0) {
        d = mix(P.wing[w].d[0].xyz, P.wing[w].d[1].xyz, x * x);
      } else {
        d = mix(P.wing[w].d[1].xyz, P.wing[w].d[2].xyz, sat((x - 1.0) / 0.78));
      }
      d = normalize(d);
      let back = normalize(cross(nn, s.t)) * a.w;
      root = s.p + back * mix(0.022, -0.004, smoothstep(1.2, 1.8, x));
      span = x * 0.5;
    } else {
      let ang = (a.z + 0.5) / 6.0 * P.fan;
      nn = normalize(vec3f(a.w * 0.09 * a.z, 1.0, 0.0));
      d = normalize(vec3f(a.w * sin(ang), P.tailPitch - 0.02 * a.z, -cos(ang)));
      root = vec3f(a.w * 0.0045 * (a.z + 0.5), 0.007, -0.335);
    }
    nn = normalize(nn - d * dot(nn, d));
    var lat = cross(nn, d) * a.w;
    lat = normalize(lat - nn * 0.10);
    let L = b.x;
    let bend = u * u * L;
    p = root + d * (u * L) + lat * (b.z * bend)
      + nn * (b.w * (1.0 - 0.5 * P.land)
      + (P.flex * smoothstep(0.6, 1.8, a.z) * f32(c.x < 2.5) - 0.05) * bend);
    if (c.x > 2.5) {
      p += (vec3f(P.sway.x, P.sway.y, 0.0) + vec3f(-a.w * 0.10 * f32(c.y > 2.5) * u, 0.0, 0.0))
        * bend;
    }
    if (c.y > 2.5) {
      let e = P.pos + P.X * p.x + P.Y * p.y + P.Z * p.z - F.camPos;
      let q = cross(d, normalize(vec3f(dot(e, P.X), dot(e, P.Y), dot(e, P.Z))));
      lat = normalize(lat + q * sign(dot(q, lat)) * 1.6 * smoothstep(0.1, 0.5, u));
    }
    half = halfWidth(c.y, u) * b.y;
    let v = a.y;
    let vane = select(v * 0.62, v * 0.38, v < 0.0);
    side = lat * vane;
    o.uv = vec4f(u, v, L, span);
    n = normalize(nn + lat * v * 0.35 - d * u * 0.1);
    o.lp = p;
  }
  var wp = P.pos + P.X * p.x + P.Y * p.y + P.Z * p.z;
  o.n = P.X * n.x + P.Y * n.y + P.Z * n.z;
  var gain = 1.0;
  if (half > 0.0) {
    let dist = dot(wp - F.camPos, -vec3f(F.view[0].z, F.view[1].z, F.view[2].z));
    let px = 2.0 * dist / (length(vec3f(F.viewProj[0].y, F.viewProj[1].y, F.viewProj[2].y))
      * F.res.y);
    let h2 = max(half, px * 1.1 * smoothstep(1.0, 0.96, a.x));
    gain = max(half / max(h2, 1e-5), 0.45);
    let s = side * h2;
    wp += P.X * s.x + P.Y * s.y + P.Z * s.z;
  }
  o.k.w = gain;
  o.wp = wp;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  return o;
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  if (i.wp.y < F.clipY) {
    discard;
  }
  let toCam = F.camPos - i.wp;
  let dist = length(toCam);
  let V = toCam / dist;
  var n = normalize(i.n);
  if (dot(n, V) < 0.0) {
    n = -n;
  }
  let facing = sat(dot(n, V));
  let rim = pow(1.0 - facing, 3.5);
  var c: vec3f;
  let honey = vec3f(1.0, 0.455, 0.080);
  let amber = vec3f(1.0, 0.29, 0.016);
  let blood = vec3f(1.0, 0.22, 0.022);
  let carmine = vec3f(1.0, 0.055, 0.035);
  let steel = vec3f(0.035, 0.11, 0.62);
  if (i.k.x < 0.5) {
    let p = i.lp;
    let ln = i.ln;
    let axis = normalize(P.Z);
    let va = V - axis * dot(V, axis);
    let na = n - axis * dot(n, axis);
    let across = sat(dot(normalize(na), va / max(length(va), 1e-3)));
    let f3 = pow(mix(facing, across, smoothstep(0.15, 0.5, length(va)) * 0.85), 3.0);
    let back = smoothstep(-0.05, 0.75, ln.y) * smoothstep(0.40, 0.37, p.z);
    let flow = textureSampleLevel(tNoise, sWrap,
      vec2f(p.z * 1.7 + P.time * 0.21, atan2(ln.x, ln.y) * 0.16), 0.0).g;
    c = mix(honey, amber, back * 0.75)
      * mix(1.5 + (14.0 + 8.0 * flow) * f3 * f3, 0.26 + (15.0 + 8.0 * flow) * pow(f3, 3.5), back);
    let q = vec2f(p.z * 30.0, atan2(ln.x, ln.y) * 6.0);
    let row = floor(q.x);
    let cell = vec2f(fract(q.x), fract(q.y + 0.5 * (row % 2.0)) - 0.5);
    let sc = length(vec2f(cell.x * 0.8, cell.y));
    let fine = sat(1.6 - fwidth(q.x) * 2.2) * smoothstep(0.33, 0.26, p.z);
    c *= 1.0 + fine * (smoothstep(0.62, 0.30, sc) * 0.26 - 0.13);
    let throat = smoothstep(0.235, 0.275, p.z) * smoothstep(0.414, 0.396, p.z)
      * smoothstep(0.15, -0.30, ln.y);
    let brow = smoothstep(0.366, 0.386, p.z) * smoothstep(0.418, 0.402, p.z);
    let red = max(throat, brow);
    c = mix(c, carmine * (1.3 + 2.2 * f3), red * 0.92);
    let band = smoothstep(0.195, 0.215, p.z) * smoothstep(0.262, 0.240, p.z)
      * smoothstep(0.35, -0.2, ln.y);
    c *= 1.0 - 0.62 * band;
    c += steel * back * (0.10 + 2.0 * facing * (1.0 - facing));
    c = mix(c, vec3f(0.22, 0.05, 0.02) * (0.4 + rim * 5.0), smoothstep(0.408, 0.414, p.z));
    let eye = distance(vec3f(abs(p.x), p.y, p.z), vec3f(0.054, 0.032, 0.368));
    c = mix(c, vec3f(0.03, 0.012, 0.01)
      + vec3f(6.0) * pow(sat(dot(n, normalize(V + vec3f(0.2, 0.9, 0.2)))), 500.0),
      smoothstep(0.0150, 0.0120, eye));
    c += honey * rim * 3.6;
  } else {
    let u = i.uv.x;
    let v = i.uv.y;
    let span = i.uv.w;
    var glow = mix(3.0, 1.15, smoothstep(0.0, 1.0, span));
    var hue = smoothstep(0.05, 0.95, span);
    if (i.k.x > 2.5) {
      glow = 2.3;
      hue = 0.25 + 0.45 * u;
    }
    let flow = textureSampleLevel(tNoise, sWrap, vec2f(span * 0.9 - P.time * 0.23 + u * 0.2, i.k.z),
      0.0).g;
    glow *= 0.75 + 0.55 * flow;
    if (i.k.x < 1.5) {
      let q = vec2f(u * 5.0, span * 34.0);
      let row = floor(q.x);
      let cell = vec2f(fract(q.x), fract(q.y + 0.5 * (row % 2.0)) - 0.5);
      let sc = length(vec2f(cell.x * 0.8, cell.y));
      let fine = sat(1.6 - fwidth(q.y) * 2.2);
      c = mix(honey, amber, hue) * glow * 1.15 * (0.75 + 0.5 * facing)
        * (1.0 + fine * (smoothstep(0.62, 0.3, sc) * 0.5 - 0.28))
        + honey * smoothstep(0.10, 0.0, u) * 2.2;
    } else {
      let fw = fwidth(v);
      let q = u * i.uv.z;
      let thin = smoothstep(0.35, 1.0, u);
      hue = sat(hue + 0.35 * thin);
      c = mix(mix(honey, amber, smoothstep(0.0, 0.5, hue)), blood, smoothstep(0.45, 1.05, hue))
        * glow * (1.0 - 0.35 * thin);
      let shade = mix(1.30, 0.50, smoothstep(-0.9, 0.9, v));
      c *= shade;
      let shaft = exp(-pow(v / (0.07 + fw * 0.7), 2.0)) * sat(0.10 / max(fw, 0.02))
        * (1.0 - 0.6 * u);
      c += honey * shaft * glow * 0.75;
      let barbs = sin((q * 1.0 - abs(v) * 0.030) * 900.0);
      c *= 1.0 + 0.16 * barbs * sat(1.4 - fwidth(q) * 420.0);
      c += mix(honey, amber, hue) * smoothstep(0.80, 1.0, abs(v)) * glow * 0.45
        * sat(0.5 / max(fw, 0.05));
      if (i.k.x > 2.5) {
        let spot = smoothstep(0.16, 0.08, abs(u - 0.70 + 0.35 * f32(i.k.y > 2.5)))
          * smoothstep(0.0, 0.5, abs(v));
        c += honey * spot * 1.8;
      }
    }
    c += amber * rim * 1.6;
    let top = smoothstep(0.1, 0.9, dot(normalize(i.n), P.Y));
    c += steel * top * (1.0 - span) * (0.04 + 0.5 * pow(1.0 - facing, 1.5));
  }
  c *= P.col.rgb / vec3f(1.0, 0.56, 0.20) * P.level * i.k.w * 2.0;
  c += (F.ambSky + F.moonCol * 0.3) * vec3f(0.25, 0.3, 0.45);
  let h = hazeAmount(dist, i.wp.y);
  return vec4f(mix(c, hazeColor(-V), h), 1.0);
}`

const TRAIL_WGSL = `
struct TOut {
  @builtin(position) pos: vec4f,
  @location(0) v: f32,
  @location(1) c: vec3f,
  @location(2) y: f32
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32,
  @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f,
  @location(4) eb: f32, @location(5) ec: f32) -> TOut {
  var o: TOut;
  let t = f32(vi >> 1u) / 4.0;
  let v = f32(vi & 1u) * 2.0 - 1.0;
  let tail = ii >= ${2 * POINTS}u;
  if (min(eb, ec) < 0.0 || max(eb, ec) <= 0.0) {
    o.pos = vec4f(0.0, 0.0, 0.0, 1.0);
    return o;
  }
  let p = b.xyz + 0.5 * t * (c.xyz - a.xyz
    + t * (2.0 * a.xyz - 5.0 * b.xyz + 4.0 * c.xyz - d.xyz
    + t * (3.0 * (b.xyz - c.xyz) + d.xyz - a.xyz)));
  let T = 0.5 * (c.xyz - a.xyz
    + t * (2.0 * (2.0 * a.xyz - 5.0 * b.xyz + 4.0 * c.xyz - d.xyz)
    + 3.0 * t * (3.0 * (b.xyz - c.xyz) + d.xyz - a.xyz)));
  let age = mix(b.w, c.w, t);
  let e = mix(eb, ec, t);
  let toCam = F.camPos - p;
  var s = cross(T, toCam);
  let l = length(s);
  s = select(F.camRight, s / max(l, 1e-6), l > 1e-5);
  let left = max(1.0 - age, 0.0);
  var w = select(0.030, 0.105, tail) * pow(left, 0.7) * mix(0.35, 1.0, smoothstep(0.0, 0.10, age));
  let px = 2.0 * length(toCam)
    / (length(vec3f(F.viewProj[0].y, F.viewProj[1].y, F.viewProj[2].y)) * F.res.y);
  let w2 = max(w, px * 1.3);
  let wp = p + s * v * w2;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.v = v;
  o.y = wp.y;
  let hot = mix(vec3f(1.0, 0.58, 0.20), vec3f(1.0, 0.27, 0.05), smoothstep(0.0, 0.35, age));
  let col = mix(hot, vec3f(0.80, 0.045, 0.012), smoothstep(0.25, 0.9, age));
  o.c = col * F.birdLevel * e * pow(left, 1.6) * (w / w2) * select(3.6, 0.85, tail)
    * (1.0 - hazeAmount(length(toCam), p.y));
  return o;
}

@fragment fn fs(i: TOut) -> @location(0) vec4f {
  if (i.y < F.clipY) {
    discard;
  }
  let k = max(exp(-4.0 * i.v * i.v) - 0.0183, 0.0);
  return vec4f(i.c * k, 1.0);
}`

export async function createSwallow(ctx) {
  const { device } = ctx
  const V = GPUShaderStage.VERTEX
  const Fr = GPUShaderStage.FRAGMENT
  const mesh = buildMesh()
  const layout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: V | Fr,
        buffer: { type: 'uniform', minBindingSize: POSE_FLOATS * 4 },
      },
    ],
  })
  const pose = new Float32Array(POSE_FLOATS)
  const ubo = ctx.empty(
    POSE_FLOATS * 4,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    'swallow pose'
  )
  const group = device.createBindGroup({
    layout,
    entries: [{ binding: 0, resource: { buffer: ubo } }],
  })
  const vb = ctx.buffer(mesh.v, GPUBufferUsage.VERTEX, 'swallow')
  const ib = ctx.buffer(mesh.i, GPUBufferUsage.INDEX, 'swallow')
  const slot = (loc, extra = []) => ({
    arrayStride: 20,
    stepMode: 'instance',
    attributes: [
      { shaderLocation: loc, offset: 0, format: 'float32x4' },
      ...extra,
    ],
  })
  const [bird, ribbon] = await Promise.all([
    ctx.pipelines({
      label: 'swallow',
      module: ctx.shader(BIRD_WGSL, 'swallow'),
      layouts: [layout],
      buffers: [
        {
          arrayStride: 48,
          attributes: [0, 1, 2].map(k => ({
            shaderLocation: k,
            offset: k * 16,
            format: 'float32x4',
          })),
        },
      ],
    }),
    ctx.pipelines({
      label: 'trail',
      module: ctx.shader(TRAIL_WGSL, 'trail'),
      topology: 'triangle-strip',
      blend: BLEND.add,
      depthWrite: false,
      buffers: [
        slot(0),
        slot(1, [{ shaderLocation: 4, offset: 16, format: 'float32' }]),
        slot(2, [{ shaderLocation: 5, offset: 16, format: 'float32' }]),
        slot(3),
      ],
    }),
  ])
  const S = 5
  const pts = new Float32Array(RIBBONS * POINTS * S)
  const tb = ctx.empty(
    pts.byteLength,
    GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    'trail'
  )
  let since = 1
  let last = null
  function trail(state, tips, dt) {
    const b = state.bird
    const sp = v3.len(b.vel)
    const energy = smoothstep(1.5, 7, sp) * (1 - (b.land ?? 0))
    const w = state.wind
    const jump = !last || v3.len(v3.sub(b.pos, last)) > 6
    last = [...b.pos]
    since += dt
    const push = since > 1 / 75
    if (push) since = 0
    for (let r = 0; r < RIBBONS; r++) {
      const o = r * POINTS * S
      const tip = tips[r]
      const at = i => o + i * S
      if (jump)
        for (let i = 0; i < POINTS; i++) pts.set([...tip, 1, i ? 0 : -1], at(i))
      if (push) pts.copyWithin(at(2), at(1), at(POINTS - 1))
      const relax = Math.min(0.45, 20 * dt)
      for (let i = 2; i < POINTS; i++) {
        const k = at(i)
        const age = (pts[k + 3] = Math.min(1, pts[k + 3] + dt / LIFE))
        if (age >= 1) {
          pts[k + 4] = 0
          continue
        }
        const drift = dt * smoothstep(0, 0.6, age) * 0.75
        const x = pts[k]
        const z = pts[k + 2]
        pts[k] +=
          w[0] * drift + Math.sin(z * 1.3 + state.time * 1.7) * 0.22 * drift
        pts[k + 1] +=
          Math.sin(x * 1.1 + z * 0.7 + state.time * 1.3) * 0.3 * drift
        pts[k + 2] +=
          w[2] * drift + Math.cos(x * 1.2 - state.time) * 0.2 * drift
        if (i > 2 && i < POINTS - 1)
          for (let c = 0; c < 3; c++)
            pts[k + c] +=
              ((pts[k - S + c] + pts[k + S + c]) / 2 - pts[k + c]) * relax
      }
      const h = at(1)
      pts.set([...tip, 0, energy], h)
      for (let c = 0; c < 3; c++) pts[o + c] = 2 * pts[h + c] - pts[h + S + c]
      pts[o + 3] = 0
      pts[o + 4] = -1
    }
    device.queue.writeBuffer(tb, 0, pts)
  }
  return {
    triangles: mesh.i.length / 3,
    update(state, dt) {
      const far = v3.len(v3.sub(state.eye, state.bird.pos))
      const size = 1.3 + 0.9 * smoothstep(14, 75, far)
      const tips = writePose(pose, state.bird, state.time, size)
      device.queue.writeBuffer(ubo, 0, pose)
      trail(state, tips, dt)
    },
    draw(pass, kind) {
      pass.setPipeline(bird[kind])
      pass.setBindGroup(1, group)
      pass.setVertexBuffer(0, vb)
      pass.setIndexBuffer(ib, 'uint32')
      pass.drawIndexed(mesh.i.length)
    },
    blend(pass, kind) {
      pass.setPipeline(ribbon[kind])
      for (let i = 0; i < 4; i++) pass.setVertexBuffer(i, tb, i * S * 4)
      pass.draw(10, RIBBONS * POINTS - 3)
    },
  }
}

const G = 9.8
const STEP = 1 / 120
const MIN_SPEED = 4.2
const MAX_SPEED = 26
const CLEARANCE = 1.2

const ROCKS = [
  ...HUTS.map(h => ({ c: [h.x, h.y + 3, h.z], r: 4.5, ry: 4.5, up: 0.8 })),
  { c: [CHURCH.x, CHURCH.y + 5, CHURCH.z], r: 5.5, ry: 11, up: 0 },
  { c: [TREE.x, TREE.y + 5, TREE.z], r: 3.6, ry: 9.5, up: 0, tree: true },
]

const floorAt = (x, z) => Math.max(0, terrainH(x, z))
const wrap = a => a - TAU * Math.round(a / TAU)
const ease = (rate, h) => 1 - Math.exp(-rate * h)

const limit = (v, m) => {
  const l = v3.len(v)
  return l > m ? v3.mul(v, m / l) : v
}

const roofAt = (x, z) => {
  let y = -1e9
  for (const o of ROCKS)
    if (o.up) {
      const d2 = (x - o.c[0]) ** 2 + (z - o.c[2]) ** 2
      if (d2 < o.r * o.r) y = Math.max(y, o.c[1] + Math.sqrt(o.r * o.r - d2))
    }
  return y
}

export function createFlight() {
  let mode = 'fly'
  let yaw = 0
  let pitch = 0
  let speed = 8
  let yawRate = 0
  let pitchRate = 0
  let acc = 0
  let slip = [0, 0, 0]
  let clock = 0
  let theta = 0
  let rest = 1
  let last = null
  let prevT = null
  let tVel = [0, 0, 0]
  let press = 0
  let point = null
  let wait = 0
  let land = 0
  let glide = null
  let face = 0
  let hop = 0
  let look = [0, 0]
  let lookTo = [0, 0]
  let lookIn = 0
  const P = {
    bank: 0,
    lift: 0,
    flap: 0,
    beat: 0.5,
    tuck: 0,
    fan: 0,
    flare: 0,
    tailLift: 0,
    head: [0, 0],
    sway: [0, 0],
    power: 0.5,
  }
  const heading = () => {
    const c = Math.cos(pitch)
    return [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c]
  }
  const steerFrom = v => {
    const l = v3.len(v)
    if (l > 0.5) {
      yaw = Math.atan2(v[0], v[2])
      pitch = Math.asin(clamp(v[1] / l, -0.95, 0.95))
    }
    speed = clamp(l, MIN_SPEED, MAX_SPEED)
    slip = [0, 0, 0]
  }

  function fly(b, T, h) {
    let aim = v3.add(T, limit(v3.mul(tVel, 0.1), 2))
    let d = v3.sub(aim, b.pos)
    let dist = v3.len(d)
    const calmly = mode === 'fly' ? rest * smoothstep(9, 4, dist) : 0
    if (calmly > 0.01) {
      const s = Math.sin(theta)
      const c = Math.cos(theta)
      const a = 0.35 * Math.sin(clock * 0.23)
      const R = 2.2
      const e = [
        R * s,
        R * 0.42 * s * c + 0.25 * Math.sin(clock * 0.7),
        R * 0.95 * s * c,
      ]
      const o = [
        e[0] * Math.cos(a) + e[2] * Math.sin(a),
        e[1],
        e[2] * Math.cos(a) - e[0] * Math.sin(a),
      ]
      const near = v3.len(v3.sub(v3.add(T, o), b.pos))
      theta +=
        ((h * 5.2) / (R * Math.hypot(c, Math.cos(2 * theta)) + 0.3)) *
        clamp(2.4 - near)
      aim = v3.lerp(aim, v3.add(T, o), calmly)
    }
    const roof = roofAt(aim[0], aim[2])
    if (aim[1] < roof + 1) aim[1] = roof + 1
    aim[1] = Math.max(aim[1], floorAt(aim[0], aim[2]) + CLEARANCE + 0.3)
    d = v3.sub(aim, b.pos)
    dist = v3.len(d)
    const dir = heading()
    for (const o of ROCKS) {
      if (o.tree && mode !== 'fly') continue
      const q = v3.mad(b.pos, dir, Math.min(speed * 0.38, dist + 1))
      const e = [
        (q[0] - o.c[0]) / o.r,
        (q[1] - o.c[1]) / o.ry,
        (q[2] - o.c[2]) / o.r,
      ]
      const l = v3.len(e)
      if (l > 1.6 || l < 0.05) continue
      const n = v3.norm([e[0] / o.r, e[1] / o.ry + o.up * 0.25, e[2] / o.r])
      const side = v3.dot(n, d)
      const k = smoothstep(1.6, 1.05, l)
      if (side > 0) continue
      d = v3.mad(d, n, (-side + dist * 0.45) * k)
      if (!o.up) {
        const t = [n[2], 0, -n[0]]
        d = v3.mad(d, t, (v3.dot(t, dir) < 0 ? -1 : 1) * dist * 0.9 * k)
      }
    }
    const flat = Math.hypot(d[0], d[2])
    const away = wrap(Math.atan2(d[0], d[2]) - yaw)
    const turn = Math.abs(away)
    const wantYaw = away * smoothstep(0.15, 0.9, flat)
    let wantPitch = clamp(Math.atan2(d[1], flat + 0.6), -1.1, 0.95) - pitch
    const ahead = v3.mad(b.pos, dir, speed * 0.28)
    const gap =
      Math.min(
        ahead[1] - floorAt(ahead[0], ahead[2]),
        b.pos[1] - floorAt(b.pos[0], b.pos[2])
      ) - CLEARANCE
    if (gap < 0.6) wantPitch = Math.max(wantPitch, (0.6 - gap) * 0.9 - pitch)
    const grip = Math.min(8.5, 105 / speed)
    yawRate += (clamp(wantYaw * 9, -grip, grip) - yawRate) * ease(20, h)
    pitchRate += (clamp(wantPitch * 8, -5.5, 5.5) - pitchRate) * ease(18, h)
    yaw += yawRate * h
    pitch = clamp(pitch + pitchRate * h, -1.2, 1.05)
    const cruise =
      mode === 'perch'
        ? clamp(dist * 1.5, 6.5, MAX_SPEED)
        : clamp(
            dist * 2.5 + v3.len(tVel) * 0.75,
            lerp(6, 4.7, calmly),
            MAX_SPEED
          )
    const want = Math.max(
      MIN_SPEED,
      cruise * lerp(1, 0.5, smoothstep(0.7, 2.4, turn))
    )
    acc += (clamp((want - speed) * 6, -34, 48) - acc) * ease(16, h)
    speed = clamp(
      speed + (acc - Math.sin(pitch) * 5) * h,
      MIN_SPEED - 0.4,
      MAX_SPEED
    )
    const lag = limit(v3.mul(d, 1.1), 4.5 * smoothstep(0.35, 1.4, turn) + 0.6)
    slip = v3.lerp(slip, lag, ease(11, h))
    return v3.mad(slip, heading(), speed)
  }
  function skim(b, v, T, h) {
    const w = 22
    const out = [0, 0, 0]
    const gx = b.pos[0] + v[0] * 0.09
    const gz = b.pos[2] + v[2] * 0.09
    const y = Math.max(
      floorAt(gx, gz) + 0.5,
      roofAt(b.pos[0], b.pos[2]) + 0.4,
      roofAt(b.pos[0] + v[0] * 0.12, b.pos[2] + v[2] * 0.12) + 0.4
    )
    const off = limit([b.pos[0] - T[0], 0, b.pos[2] - T[2]], 5.5)
    off[1] = clamp(b.pos[1] - y, -4, 4)
    for (let c = 0; c < 3; c++) {
      const e = Math.exp(-w * h)
      const k = (v[c] + w * off[c]) * h
      out[c] = ((off[c] + k) * e - off[c]) / h
      v[c] = (v[c] - w * k) * e
    }
    return out
  }
  function pose(b, dt, demand, hover) {
    const vy = b.vel[1]
    const sp = v3.len(b.vel)
    const P1 = 1 - land
    P.power = damp(P.power, clamp(demand), 9, dt)
    P.beat = damp(P.beat, smoothstep(0.16, 0.62, P.power) * P1, 9, dt)
    P.flap =
      (P.flap + TAU * dt * lerp(2.9, 5.4, P.power) * (P.beat > 0.02 ? 1 : 0)) %
      TAU
    if (P.beat <= 0.02) P.flap = damp(P.flap, 1.2, 4, dt)
    P.bank = damp(
      P.bank,
      clamp(Math.atan((sp * yawRate) / (G * 1.7)), -1.25, 1.25) * P1,
      13,
      dt
    )
    P.tuck = damp(
      P.tuck,
      (smoothstep(13, 25, sp) * 0.6 + smoothstep(-3, -12, vy) * 0.5) *
        (1 - P.beat * 0.6) *
        P1,
      5,
      dt
    )
    P.fan = damp(
      P.fan,
      clamp(
        Math.abs(yawRate) / 6 +
          P.flare +
          smoothstep(6, 3, sp) * 0.35 +
          clamp(-acc / 40) * 0.5
      ) *
        (1 - land * 0.85),
      9,
      dt
    )
    P.lift = damp(
      P.lift,
      lerp(
        (hover ? 0.28 : 0) + smoothstep(8, 3.5, sp) * 0.16 + P.flare * 0.75,
        0.62,
        smoothstep(0.1, 0.9, land)
      ),
      9,
      dt
    )
    P.tailLift = damp(P.tailLift, -pitchRate * 0.05 - land * 0.1, 7, dt)
    P.sway = [
      damp(P.sway[0], clamp(yawRate * 0.09, -0.5, 0.5), 6, dt),
      damp(P.sway[1], clamp(-vy * 0.02, -0.25, 0.25) - land * 0.05, 5, dt),
    ]
    if (land > 0.8) {
      lookIn -= dt
      if (lookIn < 0) {
        lookIn = 0.5 + Math.random() * 2.1
        lookTo = [(Math.random() * 2 - 1) * 1.05, (Math.random() - 0.35) * 0.5]
      }
    } else lookTo = [clamp(yawRate * 0.11, -0.55, 0.55), 0]
    look = [
      damp(look[0], lookTo[0], land > 0.8 ? 16 : 8, dt),
      damp(
        look[1],
        lookTo[1] - (land > 0 ? 0.4 * land : P.lift * 0.8),
        land > 0.8 ? 16 : 8,
        dt
      ),
    ]
    P.head = look
    Object.assign(b, P, { dir: heading(), land })
  }

  return {
    get landed() {
      return mode === 'perch' && land > 0.92
    },
    perch(state, p) {
      mode = 'perch'
      point = [...p]
      wait = 0
      glide = null
      land = 0
    },
    leave() {
      if (mode !== 'perch') return
      mode = 'fly'
      glide = null
      hop = 1
      pitch = 0.7
      speed = 6.5
      P.power = 1
      P.beat = 0.6
    },
    update(state, target, dt) {
      const b = state.bird
      if (!(dt > 0)) return
      dt = Math.min(dt, 0.1)
      if (!last || v3.len(v3.sub(b.pos, last)) > 0.01) {
        steerFrom(b.vel)
        prevT = [...target]
        tVel = [0, 0, 0]
      }
      clock += dt
      const start = [...b.pos]
      prevT ??= [...target]
      tVel = v3.lerp(
        tVel,
        limit(v3.mul(v3.sub(target, prevT), 1 / dt), 32),
        ease(13, dt)
      )
      rest = damp(
        rest,
        v3.len(tVel) < 1.6 ? 1 : 0,
        v3.len(tVel) < 1.6 ? 2.2 : 9,
        dt
      )
      press = b.press ?? 0
      const n = Math.ceil(dt / STEP - 1e-6)
      const h = dt / n
      let demand
      let hover = false
      if (mode === 'perch') {
        const foot = v3.add(point, [0, 0.13, 0])
        wait += dt
        const d = v3.sub(foot, b.pos)
        if (!glide && (v3.len(d) < 7.5 || wait > 3.6)) {
          const v0 = v3.mad(slip, heading(), speed)
          const T = clamp((2.1 * v3.len(d)) / speed, 0.85, 1.9)
          const m = limit(v0, (2.6 * v3.len(d)) / T)
          const in_ = Math.atan2(d[0], d[2])
          const cam = Math.atan2(state.eye[0] - foot[0], state.eye[2] - foot[2])
          const a = cam + 1.0
          const c = cam - 1.0
          glide = { p: [...b.pos], v: m, T, t: 0, yaw }
          face = Math.abs(wrap(a - in_)) < Math.abs(wrap(c - in_)) ? a : c
        }
        if (!glide) {
          for (let i = 0; i < n; i++)
            b.pos = v3.mad(b.pos, fly(b, v3.add(foot, [0, 1.0, 0]), h), h)
          demand = 0.3 + acc / 45 + pitch * 0.6
        } else {
          glide.t += dt
          const u = Math.min(1, glide.t / glide.T)
          const u2 = u * u
          const u3 = u2 * u
          const end = [0, 0.5, 0]
          b.pos = [0, 1, 2].map(
            i =>
              (2 * u3 - 3 * u2 + 1) * glide.p[i] +
              (u3 - 2 * u2 + u) * glide.T * glide.v[i] +
              (3 * u2 - 2 * u3) * foot[i] +
              (u3 - u2) * glide.T * end[i]
          )
          P.flare = damp(
            P.flare,
            smoothstep(0.35, 0.75, u) * (1 - land),
            12,
            dt
          )
          land = u >= 1 ? Math.min(1, land + dt / 0.6) : 0
          const k = smoothstep(0.3, 1, u)
          const y0 = yaw
          yaw = glide.yaw + wrap(face - glide.yaw) * k
          yawRate = damp(yawRate, wrap(yaw - y0) / dt, 10, dt)
          const v = v3.mul(v3.sub(b.pos, start), 1 / dt)
          pitch = damp(
            pitch,
            u < 0.9 ? Math.asin(clamp(v[1] / (v3.len(v) + 2), -0.6, 0.6)) : 0,
            8,
            dt
          )
          speed = Math.max(MIN_SPEED, v3.len(v))
          acc = 0
          pitchRate = 0
          demand = u < 1 ? 0.15 + smoothstep(0.35, 0.7, u) * 0.85 : 0
          if (land > 0) b.pos[1] -= Math.sin(land * Math.PI) * 0.045
        }
      } else {
        land = Math.max(0, land - dt / 0.22)
        P.flare = damp(P.flare, 0, 8, dt)
        hop = Math.max(0, hop - dt / 0.9)
        const low = smoothstep(0.35, 0.5, press)
        const v = [...b.vel]
        for (let i = 0; i < n; i++) {
          const T = v3.lerp(prevT, target, (i + 1) / n)
          let move = low < 1 ? fly(b, T, h) : null
          if (low > 0) {
            const s = skim(b, v, T, h)
            move = move ? v3.lerp(move, s, low) : s
          }
          b.pos = v3.mad(b.pos, move, h)
          for (const o of ROCKS) {
            const e = [
              (b.pos[0] - o.c[0]) / o.r,
              (b.pos[1] - o.c[1]) / o.ry,
              (b.pos[2] - o.c[2]) / o.r,
            ]
            const l = v3.len(e)
            if (l < 1.06 && l > 0.01 && !hop) {
              const k =
                ease(o.up ? 12 + 60 * (1.06 - l) : 9, h) * (1.06 / l - 1)
              b.pos = [0, 1, 2].map(
                c => b.pos[c] + (c === 1 && !o.up ? 0 : b.pos[c] - o.c[c]) * k
              )
              if (o.up) b.pos[1] += (1.06 - l) * 14 * h
            }
          }
          const g = floorAt(b.pos[0], b.pos[2]) + lerp(CLEARANCE, 0.32, low)
          if (b.pos[1] < g) {
            b.pos[1] += (g - b.pos[1]) * ease(30, h)
            pitch = Math.max(pitch, 0)
          }
        }
        const moved = v3.mul(v3.sub(b.pos, start), 1 / dt)
        const sp = v3.len(moved)
        if (low > 0.5) {
          const y0 = yaw
          if (Math.hypot(moved[0], moved[2]) > 0.9)
            yaw += wrap(Math.atan2(moved[0], moved[2]) - yaw) * ease(16, dt)
          yawRate = damp(yawRate, clamp(wrap(yaw - y0) / dt, -8, 8), 12, dt)
          pitch = damp(
            pitch,
            sp > 1 ? clamp(moved[1] / (sp + 2), -0.7, 0.5) : 0,
            10,
            dt
          )
          pitchRate = 0
          acc = 0
          speed = clamp(sp, MIN_SPEED, MAX_SPEED)
          slip = v3.sub(moved, v3.mul(heading(), speed))
          slip = limit(slip, 3)
          hover = sp < 3.5
          demand = 0.35 + smoothstep(5, 1.5, sp) * 0.6
        } else
          demand =
            0.26 +
            acc / 40 +
            Math.sin(pitch) * 0.95 +
            smoothstep(6.5, 4, speed) * 0.16 +
            0.22 * Math.sin(clock * 1.7) +
            hop
      }
      b.vel = v3.mul(v3.sub(b.pos, start), 1 / dt)
      last = [...b.pos]
      prevT = [...target]
      pose(b, dt, demand, hover)
    },
  }
}
