import { v3, rng, clamp, smoothstep } from './math.js'
import { BLEND } from './gpu.js'
import { MOON_DIR } from './world.js'

const f = x => x.toFixed(5)
const wv = v => `vec3f(${v.map(f).join(', ')})`

const NAMED = [
  [88.79, 7.41, 0.45, 3500],
  [78.63, -8.2, 0.13, 12100],
  [81.28, 6.35, 1.64, 21800],
  [86.94, -9.67, 2.07, 26000],
  [85.19, -1.94, 1.74, 29000],
  [84.05, -1.2, 1.69, 27000],
  [83.0, -0.3, 2.2, 29500],
  [83.78, 9.93, 3.4, 35000],
  [83.86, -5.91, 2.75, 31000],
  [83.82, -5.39, 3.7, 30000],
  [83.85, -4.84, 4.4, 20000],
  [81.12, -2.4, 3.35, 20000],
  [84.69, -2.6, 3.8, 29000],
  [72.46, 6.96, 3.19, 6500],
  [72.8, 5.61, 3.68, 20000],
  [72.65, 8.9, 4.35, 9000],
  [73.56, 2.44, 3.71, 20000],
  [74.64, 1.71, 4.47, 4300],
  [73.72, 10.15, 4.64, 9000],
  [68.98, 16.51, 0.86, 3900],
  [67.17, 15.87, 3.4, 8000],
  [67.15, 19.18, 3.53, 4900],
  [64.95, 15.63, 3.65, 4900],
  [65.73, 17.54, 3.77, 4900],
  [81.57, 28.61, 1.65, 13600],
  [84.41, 21.14, 2.97, 15500],
  [101.29, -16.72, -1.46, 9900],
  [95.67, -17.96, 1.98, 25000],
  [104.66, -28.97, 1.5, 22200],
  [107.1, -26.39, 1.83, 6400],
  [114.83, 5.22, 0.34, 6500],
  [111.79, 8.29, 2.89, 12000],
  [116.33, 28.03, 1.14, 4700],
  [113.65, 31.89, 1.58, 9500],
]

const PLEIADES = [
  [56.87, 24.11, 2.87],
  [57.29, 24.05, 3.62],
  [56.22, 24.11, 3.7],
  [56.46, 24.37, 3.87],
  [56.58, 23.95, 4.14],
  [56.3, 24.47, 4.3],
  [57.3, 24.14, 5.05],
  [56.2, 24.29, 5.45],
]

const RAD = Math.PI / 180

const dirOf = (az, el) => [
  Math.sin(az * RAD) * Math.cos(el * RAD),
  Math.sin(el * RAD),
  -Math.cos(az * RAD) * Math.cos(el * RAD),
]

const ORION = { az: -25, el: 20.5, scale: 0.62, tilt: -31 * RAD }

function place(ra, dec) {
  const x = (84.05 - ra) * Math.cos(dec * RAD) * ORION.scale * RAD
  const y = (dec + 1.2) * ORION.scale * RAD
  const c = Math.cos(ORION.tilt)
  const s = Math.sin(ORION.tilt)
  const d = dirOf(ORION.az, ORION.el)
  const r = v3.norm(v3.cross(d, [0, 1, 0]))
  const u = v3.cross(r, d)
  return v3.norm(
    v3.add(
      d,
      v3.add(
        v3.mul(r, Math.tan(x * c - y * s)),
        v3.mul(u, Math.tan(x * s + y * c))
      )
    )
  )
}

const MW_A = dirOf(6, 4)
const MW_B = dirOf(-33, 40)
const MW_N = v3.norm(v3.cross(MW_A, MW_B))
const MW_T = v3.cross(MW_N, MW_A)

function starColor(T) {
  const t = clamp(T, 2400, 30000) / 100
  const g = x => clamp(x / 255) ** 2.2
  const c = [
    t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332,
    t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755,
    t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04,
  ].map(g)
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
  return c.map(v => v / l)
}

function buildStars() {
  const r = rng(2027)
  const out = []
  const bright = []
  const push = (d, mag, T) => {
    if (v3.dot(d, MOON_DIR) < 0.9994)
      out.push(...d, 10 ** (-0.34 * mag), ...starColor(T), r())
  }
  for (const [ra, dec, m, T] of NAMED) {
    const d = place(ra, dec)
    bright.push(d)
    push(d, m, T)
  }
  const hub = place(56.75, 24.12)
  bright.push(hub)
  for (const [ra, dec, m] of PLEIADES) {
    const p = place(ra, dec)
    push(v3.norm(v3.mad(hub, v3.sub(p, hub), 1.9)), m, 13000)
  }
  for (let n = 0; n < 7600;) {
    const y = r.range(0.02, 0.97)
    const a = r.range(-1.45, 1.45)
    const c = Math.sqrt(1 - y * y)
    const d = [Math.sin(a) * c, y, -Math.cos(a) * c]
    const m = 7.6 + Math.log10(1 - r() * 0.9999) / 0.52
    if (m < 1.2) continue
    const b = Math.asin(v3.dot(d, MW_N)) / 0.15
    if (r() > (m > 4.5 ? 0.42 + 0.58 * Math.exp(-b * b) : 0.7)) continue
    if (m < 4.2 && bright.some(q => v3.dot(q, d) > 0.9965)) continue
    const t = r()
    push(
      d,
      m,
      t < 0.22
        ? r.range(3300, 4700)
        : t < 0.6
          ? r.range(4900, 7400)
          : r.range(7600, 20000)
    )
    n++
  }
  return new Float32Array(out)
}

const TRI = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

\n`

const SHARED = `
fn pixelAngle() -> f32 {
  return 2.0 / (length(vec3f(F.viewProj[0].y, F.viewProj[1].y, F.viewProj[2].y)) * F.res.y);
}

fn cirrus(rd: vec3f) -> f32 {
  let p = rd.xz / (max(rd.y, 0.0) + 0.20);
  let q = vec2f(p.x * 0.80 + p.y * 0.60, p.y * 0.80 - p.x * 0.60) + vec2f(0.012, 0.004) * F.time;
  let w = textureSampleLevel(tNoise, sWrap, q * 0.043 + 0.31, 0.0).g;
  let m = textureSampleLevel(tNoise, sWrap, q * 0.026 + 0.7 + F.time * 0.0004, 0.0).g;
  let s = textureSampleLevel(tNoise, sWrap, q * vec2f(0.055, 0.17) + (w - 0.5) * 0.22, 0.0).g;
  return smoothstep(0.55, 0.98, m * 0.75 + s * 0.55) * smoothstep(0.02, 0.20, rd.y);
}`

const SKY = `${TRI}${SHARED} const MW_N = ${wv(MW_N)};
const MW_A = ${wv(MW_A)};
const MW_T = ${wv(MW_T)};
const MARIA = array<vec4f,
  14>(vec4f(-0.23, 0.54, 0.31, 1.0), vec4f(0.27, 0.47, 0.18, 1.0), vec4f(0.49, 0.15, 0.23, 1.0),
  vec4f(0.82, 0.29, 0.11, 1.0), vec4f(0.76, -0.12, 0.17, 0.8), vec4f(0.55, -0.27, 0.10, 0.8),
  vec4f(-0.70, 0.30, 0.26, 0.9), vec4f(-0.62, 0.02, 0.24, 0.8), vec4f(-0.27, -0.33, 0.20, 0.8),
  vec4f(-0.57, -0.41, 0.12, 0.9), vec4f(-0.33, -0.08, 0.19, 0.7), vec4f(0.06, 0.23, 0.10, 0.6),
  vec4f(-0.20, 0.84, 0.09, 0.5), vec4f(0.16, 0.83, 0.08, 0.5));

fn moonFace(q0: vec2f) -> vec3f {
  let q = vec2f(q0.x * 0.94 - q0.y * 0.34, q0.x * 0.34 + q0.y * 0.94);
  let n = vec3f(q, sqrt(max(1.0 - dot(q, q), 0.0)));
  let big = fbm3(n * 3.1 + 5.0) - 0.47;
  let fine = fbm3(n * 9.0 + 2.0) - 0.47;
  var seas = MARIA;
  var sea = 0.0;
  for (var i = 0; i < 14; i++) {
    let m = seas[i];
    sea = max(sea, m.w * smoothstep(m.z * 1.45, m.z * 0.55, length(q - m.xy) + big * 0.26));
  }
  let ty = q - vec2f(-0.14, -0.68);
  let tr = length(ty);
  let rays = pow(sat(vnoise3(vec3f(normalize(ty + 1e-4) * 4.5, 3.0)) * 1.25), 3.0) * exp(-tr * 2.0);
  let spots = exp(-tr * tr * 260.0)
    + 0.7 * exp(-dot(q - vec2f(-0.34, 0.17), q - vec2f(-0.34, 0.17)) * 380.0)
    + 0.6 * exp(-dot(q - vec2f(-0.67, 0.40), q - vec2f(-0.67, 0.40)) * 700.0);
  let alb = (0.86 + fine * 0.9 + big * 0.5) * mix(1.0, 0.20, sea) + 0.35 * rays * (1.0 - 0.4 * sea)
    + 0.5 * spots;
  let sun = dot(vec3f(q0, n.z), vec3f(0.600, -0.300, 0.742)) + fine * 0.16;
  return vec3f(1.0, 0.965, 0.90)
    * (5.2 * alb * smoothstep(-0.02, 0.42, sun) * (0.72 + 0.28 * sat(sun)) + 0.02);
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let rd = viewRay(pos.xy / F.res);
  let y = max(rd.y, 0.0);
  let hz = hazeColor(rd);
  let cm = dot(rd, F.moonDir);
  let m = pow(sat(cm * 0.5 + 0.5), 6.0);
  let ink = F.ambSky * vec3f(0.30, 0.27, 0.31) + F.moonCol * (0.004 + 0.016 * m);
  let b = y * 7.0;
  var c = mix(hz, ink, 1.0 - exp(-y * 6.0)) + vec3f(0.0018, 0.0036, 0.0078) * b * exp(1.0 - b);
  let air = exp(-0.16 / (y + 0.05));
  let lat = dot(rd, MW_N);
  if (abs(lat) < 0.42) {
    let g = vec2f(atan2(dot(rd, MW_T), dot(rd, MW_A)), lat);
    let n1 = textureSampleLevel(tNoise, sWrap, g * vec2f(0.30, 0.42) + 0.15, 0.0).g;
    let n2 = textureSampleLevel(tNoise, sWrap, g * vec2f(0.85, 1.25) + n1 * 0.12, 0.0).g;
    let w = g.y + (n1 - 0.5) * 0.10;
    let band = exp(-w * w * 48.0);
    let core = exp(-w * w * 260.0);
    let dust = smoothstep(0.42, 0.74, n2 * 0.65 + n1 * 0.35 + 0.16 * core);
    c += (vec3f(0.017, 0.022, 0.034) * band * (0.25 + 1.2 * n2) + vec3f(0.020, 0.017, 0.017) * core)
      * (1.0 - 0.72 * dust) * air * (0.9 + 1.3 * F.stars);
  }
  let ang = acos(clamp(cm, -1.0, 1.0));
  let cl = cirrus(rd);
  const R = 0.0096;
  c += F.moonCol * (0.70 * exp(-ang * 42.0) + 0.06 * exp(-ang * 12.0)) * (0.8 + 0.8 * cl);
  let hr = ang - 0.383;
  let ring = select(exp(-hr * 17.0), exp(hr * 75.0), hr < 0.0);
  let red = exp(-hr * hr * 4000.0);
  c += (vec3f(0.019, 0.030, 0.050) * ring + vec3f(0.004, 0.001, -0.003) * red) * (0.16 + 1.0 * cl)
    * smoothstep(0.0, 0.12, y);
  if (ang < R * 1.6) {
    let r = normalize(cross(F.moonDir, vec3f(0.0, 1.0, 0.0)));
    let u = cross(r, F.moonDir);
    let q = vec2f(dot(rd, r), dot(rd, u)) / R;
    let px = pixelAngle() / R;
    let l = length(q);
    c += moonFace(q / max(l, 1.0)) * sat((1.0 - l) / px + 0.5);
  }
  c = c * (1.0 - 0.45 * cl) + F.moonCol * cl * (0.045 + 0.07 * m + 0.34 * exp(-ang * 7.0));
  return vec4f(c, 1.0);
}`

const STARS = `${SHARED}

struct S {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f,
  @location(1) @interpolate(flat) c: vec3f
};

@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) d: vec4f, @location(1) k: vec4f) -> S {
  var o: S;
  let P = F.viewProj * vec4f(d.xyz, 0.0);
  let y = max(d.y, 0.0);
  let px = pixelAngle();
  let w = 3.0 + 6.0 * k.w;
  let tw = sin(F.time * w + k.w * 917.0) * sin(F.time * w * 0.37 + k.w * 311.0);
  let amp = 0.10 + 0.55 * exp(-y * 7.0);
  let ext = exp(-0.17 / (y + 0.04)) * smoothstep(0.03, 0.14, y);
  let flux = d.w * ext * (0.85 + 0.9 * F.stars) * (1.0 + amp * tw) * (1.0 - 0.75 * cirrus(d.xyz));
  let sg = max(0.66, 0.00040 / px);
  let peak = flux * 5.2 * 7.6e-7 / (px * px * sg * sg);
  let size = min(sg * sqrt(2.0 * log(max(peak / 0.0015, 1.0))), 7.0) + 0.5;
  let c = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0;
  o.q = c * size / sg;
  o.c = k.rgb * peak;
  o.pos = P + vec4f(c * size * 2.0 / F.res * P.w, 0.0, 0.0);
  if (P.w <= 0.0 || peak < 0.002) {
    o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  }
  return o;
}

@fragment fn fs(i: S) -> @location(0) vec4f {
  return vec4f(i.c * exp(-0.5 * dot(i.q, i.q)), 0.0);
}`

const METEOR = `
struct M {
  a: vec3f,
  head: f32,
  b: vec3f,
  glow: f32
};

@group(1) @binding(0) var<uniform> U: M;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) q: vec2f
};

@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  var o: O;
  let A = F.viewProj * vec4f(U.a, 0.0);
  let B = F.viewProj * vec4f(normalize(mix(U.a, U.b, U.head)), 0.0);
  let d = normalize((B.xy / B.w - A.xy / A.w) * F.res + 1e-5);
  let w = max(F.res.y / 380.0, 2.2);
  let e = f32(i >> 1u);
  let s = f32(i & 1u) * 2.0 - 1.0;
  let P = mix(A, B, e);
  o.q = vec2f(e, s * 3.0);
  o.pos = P + vec4f((vec2f(-d.y, d.x) * s + d * (e * 2.0 - 1.0)) * w * 2.0 / F.res * P.w, 0.0, 0.0);
  return o;
}

@fragment fn fs(i: O) -> @location(0) vec4f {
  let back = (1.0 - i.q.x) * U.head;
  let core = exp(-back * 7.0);
  let hot = exp(-back * 45.0);
  let w = mix(1.9, 1.1, hot);
  let g = exp(-0.5 * i.q.y * i.q.y * w * w) * smoothstep(0.0, 0.25, i.q.x);
  return vec4f((mix(vec3f(0.9, 0.62, 0.36), vec3f(0.62, 1.0, 0.86), core)
    * (0.03 + 1.1 * core * core) + vec3f(1.0, 0.98, 0.92) * hot * 3.0) * g * U.glow, 0.0);
}`

export async function createSky(ctx) {
  const { device } = ctx
  const F = GPUShaderStage.FRAGMENT
  const V = GPUShaderStage.VERTEX
  const sky = { depthWrite: false, depthCompare: 'greater-equal' }
  const uniL = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: V | F, buffer: {} }],
  })
  const catalogue = buildStars()
  const starBuf = ctx.buffer(catalogue, GPUBufferUsage.VERTEX, 'stars')
  const meteor = ctx.empty(
    32,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    'meteor'
  )
  const [dome, stars, streak] = await Promise.all([
    ctx.pipelines({ label: 'sky', module: ctx.shader(SKY, 'sky'), ...sky }),
    ctx.pipelines({
      label: 'stars',
      module: ctx.shader(STARS, 'stars'),
      topology: 'triangle-strip',
      blend: BLEND.add,
      ...sky,
      buffers: [
        {
          arrayStride: 32,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
          ],
        },
      ],
    }),
    ctx.pipelines({
      label: 'meteor',
      module: ctx.shader(METEOR, 'meteor'),
      layouts: [uniL],
      topology: 'triangle-strip',
      blend: BLEND.add,
      ...sky,
    }),
  ])
  const meteorBG = device.createBindGroup({
    layout: uniL,
    entries: [{ binding: 0, resource: { buffer: meteor } }],
  })
  const data = new Float32Array(8)
  const rand = (a, b) => a + Math.random() * (b - a)
  let wait = rand(9, 16)
  let fly = null
  let wish = false

  function aim(s) {
    const fwd = v3.norm(v3.sub(s.target, s.eye))
    const right = v3.norm(v3.cross(fwd, [0, 1, 0]))
    const up = v3.cross(right, fwd)
    const th = Math.tan(s.fov / 2)
    const dir = (x, y) =>
      v3.norm(
        v3.add(fwd, v3.add(v3.mul(right, x * th * 1.5), v3.mul(up, y * th)))
      )
    const side = Math.random() < 0.5 ? -1 : 1
    const x = side * rand(0.15, 0.85)
    const y = rand(0.8, 0.97)
    const len = rand(0.5, 0.8)
    const a = dir(x, y)
    const b = dir(x - side * len, y - len * rand(0.22, 0.42))
    a[1] = Math.max(a[1], 0.19)
    b[1] = Math.max(b[1], 0.16)
    data.set(a, 0)
    data.set(b, 4)
    fly = { t: 0, time: rand(0.55, 0.95), power: rand(0.7, 1.3) }
  }
  return {
    shoot() {
      wish = true
    },
    update(s, dt) {
      wait -= dt
      if (!fly && (wish || wait < 0)) {
        aim(s)
        wish = false
        wait = rand(12, 25)
      }
      if (!fly) return
      fly.t += dt
      const k = fly.t / fly.time
      if (k > 2.2) {
        fly = null
        return
      }
      data[3] = Math.max(0.02, Math.min(k, 1))
      data[7] =
        fly.power *
        3 *
        smoothstep(0, 0.25, k) *
        (k < 1
          ? 1 + 0.6 * smoothstep(0.7, 0.95, k)
          : 1.6 * Math.exp(-(k - 1) * 5))
      device.queue.writeBuffer(meteor, 0, data)
    },
    blend(p, kind) {
      p.setPipeline(dome[kind])
      p.draw(3)
      p.setPipeline(stars[kind])
      p.setVertexBuffer(0, starBuf)
      p.draw(4, catalogue.length / 8)
      if (fly) {
        p.setPipeline(streak[kind])
        p.setBindGroup(1, meteorBG)
        p.draw(4)
      }
    },
  }
}
