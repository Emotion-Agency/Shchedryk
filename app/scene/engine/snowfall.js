import { BLEND } from './gpu.js'
import { clamp, damp, v3 } from './math.js'

const NODES = 20
const NODE_DT = 0.09
const BURSTS = 8
const CHIMNEYS = 8
const PUFFS = 56
const CELLS = 128
const LONGEST_GLOW = 6.2
const SPECK_BYTES = 48
const NONE_VISIBLE = new Uint32Array([4, 0, 0, 0, 4, 0, 0, 0])

const SHARED = `
struct Layer {
  centre: vec3f,
  pad: f32,
  size: vec3f,
  pad2: f32
};

struct Node {
  pos: vec3f,
  age: f32,
  vel: vec3f,
  pad: f32
};

struct Burst {
  pos: vec3f,
  start: f32,
  col: vec3f,
  count: f32,
  speed: f32,
  seed: f32,
  a: f32,
  b: f32
};

struct Params {
  layers: array<Layer, 3>,
  trail: array<Node, ${NODES}>,
  bursts: array<Burst, ${BURSTS}>,
  chimneys: array<vec4f, ${CHIMNEYS}>,
  wakeC: vec3f,
  wakeR: f32,
  prevBird: vec3f,
  start: f32,
  count: f32,
  bursting: f32,
  shown: f32,
  oldest: f32,
  alive: f32,
};

@group(1) @binding(0) var<uniform> U: Params;

fn abc(q: vec3f) -> vec3f {
  let s = sin(q);
  let c = cos(q);
  return vec3f(s.z + c.y, s.x + c.z, s.y + c.x);
}

fn turbulence(p: vec3f, t: f32) -> vec3f {
  let R = mat3x3f(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
  let a = abc(p * 0.23 + vec3f(0.31, 0.17, -0.23) * t);
  let q = R * p;
  let b = abc(q * 0.61 + a * 0.7 + vec3f(-0.42, 0.35, 0.28) * t);
  let c = abc((R * q) * 1.57 + b * 0.8 + vec3f(0.6, -0.5, 0.7) * t);
  return a * 0.45 + (b * R) * 0.32 + (c * R * R) * 0.20;
}

fn airAt(p: vec3f, t: f32) -> vec3f {
  let g = textureSampleLevel(tNoise, sWrap, p.xz * 0.0065 - F.wind.xz * t * 0.0075, 0.0).g;
  return F.wind * (0.25 + 1.9 * smoothstep(0.25, 0.8, g)) * (0.45 + 0.55 * sat(p.y / 9.0))
    + turbulence(p, t) * 0.42;
}

struct Wake {
  u: vec3f,
  w: f32,
  glow: f32
};

fn wake(p: vec3f) -> Wake {
  var o: Wake;
  if (distance(p, U.wakeC) > U.wakeR) {
    return o;
  }
  var best = 1e9;
  var q = vec3f(0.0);
  var vel = vec3f(0.0);
  var age = 0.0;
  for (var i = 0; i < ${NODES - 1}; i++) {
    let a = U.trail[i].pos;
    let d = U.trail[i + 1].pos - a;
    let t = clamp(dot(p - a, d) / max(dot(d, d), 1e-5), 0.0, 1.0);
    let r = p - a - d * t;
    let l = dot(r, r);
    if (l < best) {
      best = l;
      q = r;
      age = mix(U.trail[i].age, U.trail[i + 1].age, t);
      vel = mix(U.trail[i].vel, U.trail[i + 1].vel, t);
    }
  }
  let s = length(vel);
  let power = smoothstep(2.0, 15.0, s);
  if (power <= 0.0) {
    return o;
  }
  let ax = vel / s;
  let d = sqrt(best);
  let rad = q / max(d, 1e-3);
  let core = 0.55 + 0.80 * sqrt(age);
  let x = d / core;
  let fall = exp(0.5 - 0.5 * x * x);
  let reach = exp(-best * 0.16);
  o.w = power * reach * exp(-age * 0.8);
  o.glow = power * exp(-age * 1.3 - best * 0.42);
  let vt = power * 7.0 * x * fall * exp(-age * 1.1);
  let hold = clamp(core - d, -1.6, 1.0) * power * reach * 6.5 * exp(-age * 1.6);
  o.u = ax * s * 0.30 * exp(-x * x * 0.7) * exp(-age * 1.9) + cross(ax, rad) * vt
    + rad * (hold - vt * vt / (max(d, 0.3) * (2.0 + 9.0 * o.w)) * 0.9);
  return o;
}

fn floorY(xz: vec2f) -> f32 {
  return max(occY(xz) - max(textureSampleLevel(tDeform, sClamp, mapUV(xz), 0.0).r, 0.0), 0.0);
}

fn hg(c: f32, g: f32) -> f32 {
  let k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (12.566 * k * sqrt(k));
}

`

const SPECKS = `
struct Speck {
  at: vec3f,
  look: u32,
  along: vec2f,
  across: vec2f,
  col: vec4f
};

@group(1) @binding(2) var<storage, read_write> S: array<Speck>;

struct Sprite {
  at: vec3f,
  along: vec2f,
  across: vec2f,
  energy: f32,
  blur: f32,
  px: f32
};

fn sprite(p: vec3f, v: vec3f, r: f32, shutter: f32, mirrored: bool) -> Sprite {
  var o: Sprite;
  let flip = vec3f(1.0, select(1.0, -1.0, mirrored), 1.0);
  let c = F.viewProj * vec4f(p * flip, 1.0);
  let z = c.w;
  if (z < 0.6 || (mirrored && p.y < 0.0)) {
    return o;
  }
  let res = select(F.res, ceil(F.res * 0.5), mirrored);
  let squeeze = vec2f(F.res.x * res.y / (F.res.y * res.x), 1.0);
  let lens = squeeze * vec2f(length(vec3f(F.viewProj[0].x, F.viewProj[1].x, F.viewProj[2].x)),
    length(vec3f(F.viewProj[0].y, F.viewProj[1].y, F.viewProj[2].y)));
  let px = 2.0 * z / (res.y * lens.y);
  let focus = max(distance(F.birdPos * flip, F.camPos), 16.0);
  let coc = 0.022 * min(abs(z - focus) / focus, 1.0);
  let rr = max(sqrt(r * r + coc * coc), 1.05 * px);
  let vs = vec2f(dot(v * flip, F.camRight), dot(v * flip, F.camUp));
  let sp = length(vs);
  let dir = select(vec2f(0.0, 1.0), vs / max(sp, 1e-4), sp > 1e-3);
  let ra = rr + sp * shutter * 0.5;
  o.at = vec3f(c.xy * squeeze, z);
  o.along = dir * ra * lens;
  o.across = vec2f(-dir.y, dir.x) * rr * lens;
  if (any(abs(o.at.xy) > z + abs(o.along) + abs(o.across))) {
    return o;
  }
  o.energy = min(1.0, r * r / (ra * rr)) * smoothstep(0.6, 1.6, z);
  o.blur = smoothstep(1.0, 2.4, coc / r) * smoothstep(1.5, 4.0, rr / px);
  o.px = rr / px;
  return o;
}

fn speck(s: Sprite, look: vec4f, col: vec4f) -> Speck {
  return Speck(s.at, pack4x8unorm(look), s.along, s.across, col);
}
`

const SPECK_DRAW = `
struct O {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) look: vec4f,
  @location(2) @interpolate(flat) col: vec4f
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) at: vec3f, @location(1) look: vec4f,
  @location(2) axes: vec4f, @location(3) col: vec4f) -> O {
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  return O(vec4f(at.xy + axes.xy * q.x + axes.zw * q.y, F.near, at.z), q, look, col);
}
`

const TOPS_SIM = `
@group(1) @binding(1) var<storage, read_write> T: array<f32>;

@compute @workgroup_size(64) fn sim(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2i(textureDimensions(tOcc));
  let cell = size / ${CELLS};
  let corner = vec2i(vec2u(g.x % ${CELLS}u, g.x / ${CELLS}u)) * cell;
  var top = 0.0;
  for (var y = -1; y <= cell.y; y++) {
    for (var x = -1; x <= cell.x; x++) {
      top = max(top, textureLoad(tOcc, clamp(corner + vec2i(x, y), vec2i(0), size - 1), 0).r);
    }
  }
  T[g.x] = top;
}`

const SNOW_SIM = `
struct Flake {
  pos: vec3f,
  r: f32,
  vel: vec3f,
  fade: f32
};

struct Draw {
  corners: u32,
  count: atomic<u32>,
  firstVertex: u32,
  firstInstance: u32
};

@group(1) @binding(1) var<storage, read_write> A: array<Flake>;
@group(1) @binding(3) var<storage, read_write> D: array<Draw, 2>;
@group(1) @binding(4) var<storage, read_write> T: array<f32>;
${SPECKS}
fn topAround(xz: vec2f) -> f32 {
  let c = vec2u(clamp(mapUV(xz), vec2f(0.0), vec2f(0.999)) * ${CELLS}.0);
  return T[c.y * ${CELLS}u + c.x];
}

fn lightOn(p: vec3f, glow: f32) -> vec3f {
  let m = F.moonProj * vec4f(p, 1.0);
  let uv = m.xy * vec2f(0.5, -0.5) + 0.5;
  var moon = 1.0;
  if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) {
    moon = textureSampleCompareLevel(tMoon, sCmp, uv, m.z - 0.001);
  }
  let d = distance(p, F.camPos);
  let V = (p - F.camPos) / d;
  let b = p - F.birdPos;
  let bd = dot(b, b);
  let bird = F.birdCol * F.birdLevel;
  var l = (ambientAt(p) + bird * glow * 20.0) * 0.95
    + F.moonCol * moon * (0.25 + 7.0 * hg(dot(V, F.moonDir), 0.72));
  l += bird * 9.0 / (bd + 1.2) * sat(1.0 - bd / (F.birdRadius * F.birdRadius))
    * (0.6 + hg(-dot(V, b) / sqrt(bd + 0.01), 0.62) * 14.0);
  return mix(l, hazeColor(V), hazeAmount(d, p.y));
}

@compute @workgroup_size(64) fn sim(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= arrayLength(&A)) {
    return;
  }
  var f = A[i];
  let key = vec2f(f32(i % 512u), f32(i / 512u));
  let h = hash33(vec3f(key, 3.0));
  let L = U.layers[select(select(2, 1, h.x < 0.54), 0, h.x < 0.08)];
  if (f.r == 0.0) {
    f.r = mix(0.0075, 0.0230, pow(h.y, 1.8));
    f.pos = L.centre + (hash33(vec3f(key, 11.0)) - 0.5) * L.size;
    f.fade = 1.0;
    f.vel = vec3f(0.0, -0.8, 0.0);
  }
  var glow = 0.0;
  let big = sat((f.r - 0.0075) / 0.0155);
  let t = F.time;
  let ph = h.z * 6.283;
  if (f.fade > 0.0) {
    let w = wake(f.pos);
    glow = w.glow;
    let rate = mix(2.6, 1.3, big) + 9.0 * w.w;
    let fl = 1.4 + 2.2 * h.y;
    let want = airAt(f.pos, t) + w.u
      + vec3f(sin(t * fl + ph), 0.0, cos(t * fl * 0.83 + ph * 1.7)) * 0.20 * (1.0 - w.w)
      - vec3f(0.0, 0.62 + 0.70 * sqrt(big), 0.0);
    f.vel += (want - f.vel) * (1.0 - exp(-rate * F.dt));
    f.pos += f.vel * F.dt;
    f.fade = min(1.0, f.fade + F.dt * 1.4);
    let turn = floor((f.pos - L.centre) / L.size + 0.5);
    if (any(turn != vec3f(0.0))) {
      f.pos -= turn * L.size;
      f.vel = vec3f(F.wind.x, -0.8, F.wind.z);
    }
    if (f.pos.y < topAround(f.pos.xz)) {
      let y = floorY(f.pos.xz);
      if (f.pos.y < y) {
        f.fade = -f.fade;
        if (f.pos.y > y - 0.5) {
          f.pos.y = y + 0.01;
        }
        f.vel = vec3f(0.0);
      }
    }
  } else {
    f.fade += F.dt * 1.8;
    if (f.fade >= 0.0) {
      let q = hash33(vec3f(key, fract(t * 0.137) * 977.0));
      f.pos = L.centre + (q - 0.5) * L.size;
      let top = L.centre.y + L.size.y * 0.5;
      let y = floorY(f.pos.xz);
      f.pos.y = select(top - 0.05, mix(y + 0.3, top, q.y), h.x < 0.54);
      f.fade = 0.001;
      f.vel = vec3f(F.wind.x, -0.8, F.wind.z);
    }
  }
  let e = abs(f.pos - L.centre) / (L.size * 0.5);
  var edge = 1.0 - smoothstep(0.72, 0.98, max(max(e.x, e.z), e.y));
  if (h.x < 0.54) {
    edge = 1.0 - smoothstep(0.08, 0.90, dot(e, e));
  }
  A[i] = f;
  for (var k = 0u; k < 2u; k++) {
    let mirrored = k == 1u;
    let n = select(U.shown, U.shown * 0.25, mirrored);
    let a = sat((n - f32(i)) / (n * 0.08 + 1.0)) * abs(f.fade) * edge;
    if (a < 0.004) {
      return;
    }
    let s = sprite(f.pos, f.vel, f.r, 0.016, mirrored);
    if (s.energy > 0.0) {
      let slot = k * arrayLength(&A) + atomicAdd(&D[k].count, 1u);
      S[slot] = speck(s, vec4f(s.blur, fract(f32(i) * 0.61803), smoothstep(1.6, 4.0, s.px), 0.0),
        vec4f(lightOn(f.pos, glow), 0.92 * a * pow(s.energy, 0.68)));
    }
  }
}`

const SNOW_DRAW = `${SPECK_DRAW}
@fragment fn fs(i: O) -> @location(0) vec4f {
  var r = length(i.uv);
  if (i.look.z > 0.0) {
    let th = atan2(i.uv.y, i.uv.x);
    let q = i.look.y * 6.283;
    r *= 1.0 + i.look.z * (1.0 - 0.75 * i.look.x)
      * (0.13 * cos(6.0 * th + q) + 0.12 * cos(2.0 * th + q * 5.0) + 0.07 * cos(5.0 * th - q * 3.0)
      + 0.10);
  }
  let soft = exp(-r * r * 3.0) * smoothstep(1.0, 0.7, r);
  let disc = smoothstep(1.0, 0.86, r) * (0.55 + 0.45 * r * r);
  let a = i.col.a * mix(soft, disc * 0.5, i.look.x);
  return vec4f(i.col.rgb * a, a);
}`

const DUST_SIM = `
struct Mote {
  pos: vec3f,
  age: f32,
  vel: vec3f,
  life: f32,
  col: vec3f,
  kind: f32
};

@group(1) @binding(1) var<storage, read_write> A: array<Mote>;
${SPECKS}
fn ball(h: vec3f) -> vec3f {
  let a = h.x * 6.283;
  let z = h.y * 2.0 - 1.0;
  let s = sqrt(1.0 - z * z);
  return vec3f(cos(a) * s, z, sin(a) * s) * pow(h.z, 0.4);
}

fn speckOf(m: Mote, i: u32, mirrored: bool) -> Speck {
  if (m.age >= m.life) {
    return Speck();
  }
  let t = m.age / m.life;
  let seed = fract(f32(i) * 0.754877);
  let rest = m.kind > 3.5;
  let kind = m.kind - select(0.0, 4.0, rest);
  let powder = kind > 1.5;
  let r = select(select(0.0065 + 0.0085 * seed * seed, 0.0095, kind > 0.5), 0.10 + 0.42 * sqrt(t),
    powder);
  let s = sprite(m.pos, m.vel, r, 0.020, mirrored);
  if (s.energy <= 0.0) {
    return Speck();
  }
  if (powder) {
    let c = ambientAt(m.pos) * 0.9 + F.moonCol * 0.25;
    return speck(s, vec4f(0.0),
      vec4f(c, 0.26 * s.energy * smoothstep(0.0, 0.06, t) * (1.0 - t) * (1.0 - t)));
  }
  let hot = mix(m.col, vec3f(1.0, 0.86, 0.62), 0.62) * 1.25;
  let cold = m.col * vec3f(0.62, 0.13, 0.05);
  var c = mix(mix(hot, m.col, smoothstep(0.05, 0.38, t)), cold, smoothstep(0.38, 0.95, t));
  let tw = sin(m.age * (7.0 + 13.0 * seed) + seed * 40.0);
  let flick = select(0.55 + 0.75 * max(tw, 0.0) * max(tw, 0.0), 0.15 + 2.2 * pow(max(tw, 0.0), 8.0),
    rest);
  c *= 34.0 * flick * pow(1.0 - t, 1.35) * smoothstep(0.0, 0.015, m.age + 0.004)
    * pow(s.energy, 0.86);
  if (rest) {
    c *= 0.6;
  }
  let eye = F.camPos * vec3f(1.0, select(1.0, -1.0, mirrored), 1.0);
  return speck(s, vec4f(s.blur, 0.0, 0.0, 0.0),
    vec4f(c * (1.0 - hazeAmount(distance(m.pos, eye), m.pos.y)), 0.0));
}

@compute @workgroup_size(64) fn sim(@builtin(global_invocation_id) g: vec3u) {
  let N = arrayLength(&A);
  if (g.x >= u32(U.alive)) {
    return;
  }
  let i = (u32(U.oldest) + g.x) % N;
  var m = A[i];
  let key = vec2f(f32(i % 256u), f32(i / 256u));
  let roll = fract(F.time * 0.173) * 811.0;
  let h = hash33(vec3f(key, roll));
  let h2 = hash33(vec3f(key.yx + 71.0, roll + 13.0));
  var born = false;
  let slot = f32((i + N - u32(U.start)) % N);
  if (slot < U.count) {
    born = true;
    let k = (slot + h.x) / U.count;
    let P = mix(U.prevBird, F.birdPos, k);
    let y = floorY(P.xz);
    m.age = (1.0 - k) * F.dt;
    m.kind = 0.0;
    m.pos = P + ball(h2) * (0.10 + 0.32 * h.y * h.y);
    m.vel = F.birdVel * (0.10 + 0.24 * h.z) + ball(h2.zxy) * 0.9;
    m.life = 1.5 + 2.5 * h.z * h.y;
    m.col = F.birdCol;
    if (F.birdPress > 0.05 && P.y - y < 2.5) {
      let k2 = fract(h.x * 17.3 + h2.y);
      let out = normalize(vec3f(h2.x - 0.5, 0.25 + 0.6 * h2.y, h2.z - 0.5));
      if (k2 < 0.30 * F.birdPress) {
        m.kind = 1.0;
        m.pos.y = max(y + 0.05, P.y - 0.4);
        m.vel = out * (1.5 + 5.0 * h.y) + F.birdVel * 0.30;
        m.life = 0.9 + 1.8 * h.z;
      } else if (k2 < 0.62 * F.birdPress) {
        m.kind = 2.0;
        m.pos = vec3f(P.x + (h2.x - 0.5) * 0.7, y + 0.05, P.z + (h2.z - 0.5) * 0.7);
        m.vel = out * (0.8 + 2.4 * h.y) + F.birdVel * 0.12;
        m.life = 0.8 + 1.5 * h.z;
      }
    }
  }
  for (var b = 0; b < i32(U.bursting); b++) {
    let B = U.bursts[b];
    let s = f32((i + N - u32(B.start)) % N);
    if (s >= B.count) {
      continue;
    }
    born = true;
    m.age = 0.0;
    m.col = B.col * 2.8;
    let a = h.x * 6.283;
    let k = fract(h.x * 31.7 + h2.x);
    if (k < 0.72) {
      let up = 0.25 + 0.75 * h.y;
      m.kind = select(0.0, 1.0, k < 0.56);
      let sp = B.speed * (0.50 + 0.95 * h.z * h.z + 0.15 * h2.y);
      m.pos = B.pos + ball(h2) * 0.35;
      m.vel = normalize(vec3f(cos(a) * 0.55, 0.35 + up, sin(a) * 0.55)) * sp;
      m.life = 1.4 + 2.6 * h2.z * h.z + 0.5 * h2.x;
    } else {
      let rr = 0.4 + 1.1 * h.y;
      m.kind = 2.0;
      m.pos = B.pos + vec3f(cos(a) * rr * 0.6, (h2.y - 0.5) * 0.7, sin(a) * rr * 0.6);
      m.vel = vec3f(cos(a), 0.25 + 0.9 * h2.x, sin(a)) * B.speed * (0.10 + 0.26 * h.z);
      m.life = 1.2 + 1.8 * h2.z;
    }
  }
  if (!born && m.age < m.life) {
    let rest = m.kind > 3.5;
    m.age += F.dt * select(1.0, 0.75, rest);
    let kind = m.kind - select(0.0, 4.0, rest);
    if (!rest) {
      let w = wake(m.pos);
      let air = airAt(m.pos, F.time) + w.u * 0.8;
      if (kind > 0.5 && kind < 1.5) {
        m.vel.y -= 6.5 * F.dt;
        m.vel += (air - m.vel) * (1.0 - exp(-0.75 * F.dt));
      } else {
        let sink = select(0.28 + 0.35 * fract(key.x * 0.37), 0.55, kind > 1.5);
        let swirl = turbulence(m.pos * 3.1, F.time * 2.0) * 0.55;
        m.vel += (air + swirl - vec3f(0.0, sink, 0.0) - m.vel)
          * (1.0 - exp(-(2.4 + 6.0 * w.w) * F.dt));
      }
      m.pos += m.vel * F.dt;
      let y = floorY(m.pos.xz);
      if (m.pos.y < y + 0.01 && m.pos.y > y - 1.0) {
        m.pos.y = y + 0.015;
        if (kind > 0.5 && kind < 1.5 && m.vel.y < -0.8) {
          m.vel = vec3f(m.vel.x * 0.6, -m.vel.y * (0.30 + 0.25 * h.x), m.vel.z * 0.6);
        } else {
          m.vel = vec3f(0.0);
          m.kind += 4.0;
        }
      }
    }
  }
  A[i] = m;
  S[g.x] = speckOf(m, i, false);
  if (i % 4u == 0u) {
    S[N + g.x / 4u] = speckOf(m, i, true);
  }
}`

const DUST_DRAW = `${SPECK_DRAW}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let r = length(i.uv);
  let a = mix(exp(-r * r * 3.4) * smoothstep(1.0, 0.7, r),
    smoothstep(1.0, 0.86, r) * (0.35 + 0.35 * r * r), i.look.x);
  return select(vec4f(i.col.rgb * a, 0.0), vec4f(i.col.rgb, 1.0) * i.col.a * a, i.col.a > 0.0);
}`

const SMOKE = `
struct Puff {
  pos: vec3f,
  age: f32,
  vel: vec3f,
  seed: f32,
  light: vec3f,
  level: f32
};
`

const SMOKE_SIM = `${SMOKE}
@group(1) @binding(1) var<storage, read_write> A: array<Puff>;

@compute @workgroup_size(64) fn sim(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x;
  if (i >= arrayLength(&A)) {
    return;
  }
  let C = U.chimneys[i / ${PUFFS}u];
  var p = A[i];
  if (p.seed == 0.0) {
    p.seed = 0.001 + hash11(f32(i) + 3.7);
    p.age = f32(i % ${PUFFS}u) / ${PUFFS}.0;
  }
  p.age += F.dt / 13.0;
  if (p.age >= 1.0) {
    p.age -= 1.0;
    let h = hash33(vec3f(f32(i), fract(F.time * 0.071) * 733.0, 5.0));
    p.seed = 0.001 + h.x * 0.999;
    p.pos = C.xyz + vec3f(h.y - 0.5, 0.0, h.z - 0.5) * 0.18;
    p.vel = vec3f(0.0, 1.5, 0.0);
    p.level = 0.0;
    if (C.w >= 0.0) {
      p.level = F.lights[i32(C.w)].level;
    }
  }
  let w = wake(p.pos);
  let up = p.pos.y - C.y;
  let calm = sat(up / 5.0);
  let want = vec3f(0.0, mix(1.35, 0.62, sat(p.age * 1.8)), 0.0)
    + airAt(p.pos, F.time) * vec3f(1.0, 0.5, 1.0) * (0.12 + 0.55 * calm)
    + turbulence(p.pos * 1.3 + vec3f(0.0, -F.time * 0.5, 0.0), F.time * 0.5) * 0.16 * calm
    + w.u * 0.45;
  p.vel += (want - p.vel) * (1.0 - exp(-(1.5 + 4.0 * w.w) * F.dt));
  p.pos += p.vel * F.dt;
  p.light = ambientAt(p.pos);
  A[i] = p;
}`

const SMOKE_DRAW = `${SMOKE}
@group(1) @binding(1) var<storage, read> A: array<Puff>;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) q: vec2f,
  @location(2) @interpolate(flat) light: vec3f,
  @location(3) @interpolate(flat) glow: vec3f,
  @location(4) @interpolate(flat) k: vec4f,
  @location(5) @interpolate(flat) moon: vec2f
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) id: u32) -> O {
  let i = select(id, id * 2u, F.pass_ > 0.5);
  var o: O;
  o.pos = vec4f(0.0, 0.0, -1.0, 1.0);
  let p = A[i];
  let C = U.chimneys[i / ${PUFFS}u];
  if (C.w < 0.0 || p.level < 0.01 || p.age <= 0.0 || p.pos.y < F.clipY) {
    return o;
  }
  let r = 0.20 + 1.75 * pow(p.age, 0.85);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let vs = vec2f(dot(p.vel, F.camRight), dot(p.vel, F.camUp));
  let dir = normalize(vs + vec2f(0.0, 0.05));
  let e = dir * q.x * r * 1.45 + vec2f(-dir.y, dir.x) * q.y * r;
  let wp = p.pos + F.camRight * e.x + F.camUp * e.y;
  o.pos = F.viewProj * vec4f(wp, 1.0);
  o.uv = q;
  o.q = (vec2f(dot(wp - C.xyz, F.camRight), dot(wp - C.xyz, F.camUp)) * vec2f(1.0, 0.62)
    - vec2f(0.0, F.time * 0.42)) * 0.13 + f32(i / ${PUFFS}u) * 0.37 + p.seed * 0.05;
  let d = distance(p.pos, F.camPos);
  let V = (p.pos - F.camPos) / d;
  let up = max(p.pos.y - C.y, 0.0);
  o.light = p.light * 0.55 + hazeColor(V) * hazeAmount(d, p.pos.y);
  o.glow = vec3f(1.0, 0.42, 0.13) * p.level * 0.42 * exp(-up * 0.75);
  o.k = vec4f(p.level * smoothstep(0.0, 0.02, p.age) * (1.0 - smoothstep(0.45, 1.0, p.age))
    * smoothstep(1.0, 6.0, d), p.age, hg(dot(V, F.moonDir), 0.6), 0.0);
  o.moon = normalize(vec2f(dot(F.moonDir, F.camRight), dot(F.moonDir, F.camUp)) + 1e-4);
  return o;
}

fn wisp(q: vec2f) -> f32 {
  let w = textureSampleLevel(tNoise, sWrap, q * 0.7 + 0.31, 1.0).g;
  return textureSampleLevel(tNoise, sWrap, q + vec2f(w, -w) * 0.13, 0.5).g * 0.68
    + textureSampleLevel(tNoise, sWrap, q * 2.7 - w * 0.12, 1.0).g * 0.32;
}

@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0 || i.k.x <= 0.0) {
    discard;
  }
  let n = wisp(i.q);
  let body = (1.0 - r2) * (1.0 - r2);
  let cut = mix(0.20, 0.47, sat(i.k.y * 1.4));
  let den = body * smoothstep(cut - 0.08, cut + 0.38, n);
  if (den <= 0.0) {
    discard;
  }
  let toMoon = smoothstep(cut - 0.08, cut + 0.38, wisp(i.q + i.moon * vec2f(1.0, -1.0) * 0.022));
  let rim = exp(-2.2 * toMoon * body);
  let a = i.k.x * den * mix(0.50, 0.15, sat(i.k.y * 2.2));
  return vec4f((i.light + i.glow + F.moonCol * (0.55 + 5.0 * i.k.z) * rim) * a, a);
}`

export async function createSnowfall(
  ctx,
  { flakes = 160000, dust = 24000 } = {}
) {
  const { device } = ctx
  const S = GPUShaderStage
  const B = GPUBufferUsage
  const UB = 3 * 8 + NODES * 8 + BURSTS * 12 + CHIMNEYS * 4 + 16
  const u = new Float32Array(UB)
  const ubo = ctx.empty(UB * 4, B.UNIFORM | B.COPY_DST, 'snowfall')
  const simulation = async (label, code, ...stores) => {
    const buffers = [ubo, ...stores]
    const layout = device.createBindGroupLayout({
      entries: buffers.map((_, binding) => ({
        binding,
        visibility: S.COMPUTE,
        buffer: { type: binding ? 'storage' : 'uniform' },
      })),
    })
    const pipeline = await ctx.compute(
      ctx.shader(SHARED + code, label + ' sim'),
      'sim',
      [layout],
      label
    )
    const group = device.createBindGroup({
      layout,
      entries: buffers.map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    })
    return (p, n) => {
      p.setPipeline(pipeline)
      p.setBindGroup(1, group)
      p.dispatchWorkgroups(Math.ceil(n / 64))
    }
  }
  const shape = {
    blend: BLEND.premul,
    depthWrite: false,
    topology: 'triangle-strip',
  }
  const specks = async (label, sim, draw, count, bytes, ...more) => {
    const all = ctx.empty(count * bytes, B.STORAGE, label)
    const seen = ctx.empty(
      (count + Math.ceil(count / 4)) * SPECK_BYTES,
      B.STORAGE | B.VERTEX,
      label + ' seen'
    )
    const [step, look] = await Promise.all([
      simulation(label, sim, all, seen, ...more),
      ctx.pipelines({
        label,
        module: ctx.shader(draw, label),
        buffers: [
          {
            arrayStride: SPECK_BYTES,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'unorm8x4' },
              { shaderLocation: 2, offset: 16, format: 'float32x4' },
              { shaderLocation: 3, offset: 32, format: 'float32x4' },
            ],
          },
        ],
        ...shape,
      }),
    ])
    return {
      step,
      use(p, kind) {
        p.setPipeline(look[kind])
        p.setVertexBuffer(0, seen, kind === 'refl' ? count * SPECK_BYTES : 0)
      },
    }
  }
  const smokeOf = async count => {
    const all = ctx.empty(count * 48, B.STORAGE, 'smoke')
    const layout = device.createBindGroupLayout({
      entries: ['uniform', 'read-only-storage'].map((type, binding) => ({
        binding,
        visibility: S.VERTEX,
        buffer: { type },
      })),
    })
    const [step, look] = await Promise.all([
      simulation('smoke', SMOKE_SIM, all),
      ctx.pipelines({
        label: 'smoke',
        module: ctx.shader(SHARED + SMOKE_DRAW, 'smoke'),
        layouts: [layout],
        ...shape,
      }),
    ])
    const group = device.createBindGroup({
      layout,
      entries: [ubo, all].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    })
    return {
      count,
      step,
      draw(p, kind, n) {
        p.setPipeline(look[kind])
        p.setBindGroup(1, group)
        p.draw(4, n)
      },
    }
  }
  const visible = ctx.empty(
    NONE_VISIBLE.byteLength,
    B.STORAGE | B.INDIRECT | B.COPY_DST,
    'snow visible'
  )
  const tops = ctx.empty(CELLS * CELLS * 4, B.STORAGE, 'tops')
  const [measureLand, snow, motes, smoke] = await Promise.all([
    simulation('tops', TOPS_SIM, tops),
    specks('snow', SNOW_SIM, SNOW_DRAW, flakes, 32, visible, tops),
    specks('dust', DUST_SIM, DUST_DRAW, dust, 48),
    smokeOf(CHIMNEYS * PUFFS),
  ])

  let trail = []
  let nodeT = 0
  let last = null
  let centre = null
  let isLandKnown = false
  let clock = 0
  let cursor = 0
  let alive = 0
  const born = []
  let owed = 0
  let shown = 0
  let chimneys = []
  let smokeT = 0
  const queue = []
  const emit = n => {
    const s = cursor % dust
    if (n) born.push({ start: cursor, until: clock + LONGEST_GLOW })
    cursor += n
    return s
  }
  return {
    setChimneys(list) {
      chimneys = list.slice(0, CHIMNEYS)
    },
    burst(pos, count = 600, speed = 7, color = [1.0, 0.58, 0.22]) {
      if (queue.length < 32)
        queue.push({
          pos: [...pos],
          count: Math.min(dust >> 2, Math.round(count / 0.72)),
          speed,
          color: [...color],
        })
    },
    update(state, dt) {
      const b = state.bird
      const pos = [...b.pos]
      const speed = v3.len(b.vel)
      if (!last || v3.len(v3.sub(pos, last)) > 14) {
        trail = []
        last = pos
        centre = null
      }
      for (const n of trail) {
        n.age += dt
        n.pos[0] += state.wind[0] * dt * 0.4
        n.pos[2] += state.wind[2] * dt * 0.4
      }
      nodeT += dt
      if (!trail.length || nodeT >= NODE_DT) {
        nodeT = 0
        trail.unshift({ pos: last, vel: [...b.vel], age: dt })
        if (trail.length > NODES - 1) trail.pop()
      }
      const head = { pos, vel: b.vel, age: 0 }
      const nodes = [head, ...trail]
      while (nodes.length < NODES) nodes.push(nodes[nodes.length - 1])
      const lead = v3.mad(pos, [0, 1, 0], 1.5)
      centre = centre
        ? centre.map((v, i) =>
            clamp(damp(v, lead[i], 2.2, dt), lead[i] - 6, lead[i] + 6)
          )
        : lead
      const f = v3.norm(v3.sub(state.target, state.eye))
      const fl = Math.hypot(f[0], f[2]) || 1
      const e = state.eye
      const layers = [
        [v3.mad(e, f, 9), [22, 14, 22]],
        [centre, [28, 17, 28]],
        [
          [e[0] + (f[0] / fl) * 58, 20, e[2] + (f[2] / fl) * 58],
          [132, 44, 138],
        ],
      ]
      let o = 0
      const put = (a, w) => {
        u[o] = a[0]
        u[o + 1] = a[1]
        u[o + 2] = a[2]
        u[o + 3] = w
        o += 4
      }
      for (const [c, s] of layers) {
        put(c, 0)
        put(s, 0)
      }
      const mid = [0, 1, 2].map(k => {
        const v = nodes.map(n => n.pos[k])
        return (Math.min(...v) + Math.max(...v)) / 2
      })
      const reach =
        Math.max(...nodes.map(n => v3.len(v3.sub(n.pos, mid)))) + 4.5
      for (const n of nodes) {
        put(n.pos, n.age)
        put(n.vel, 0)
      }
      owed = Math.min(
        owed +
          (dt *
            (260 + 115 * Math.min(speed, 26)) *
            (1 + 1.1 * b.press) *
            Math.min(1, b.level) *
            dust) /
            24000,
        dust / 8
      )
      clock += dt
      const count = Math.floor(owed)
      owed -= count
      const start = emit(count)
      const now = queue.splice(0, BURSTS)
      for (let i = 0; i < BURSTS; i++) {
        const q = now[i]
        if (q) {
          put(q.pos, emit(q.count))
          put(q.color, q.count)
          put([q.speed, Math.random(), 0], 0)
        } else o += 12
      }
      for (let i = 0; i < CHIMNEYS; i++) {
        const c = chimneys[i]
        put(c ? c.pos : [0, -99, 0], c ? c.id : -1)
      }
      smokeT = chimneys.some(c => state.lights[c.id].level > 0.01)
        ? 14
        : smokeT - dt
      shown = flakes * clamp(state.snowfall)
      put(mid, reach)
      put(last, start)
      while (born.length && born[0].until < clock) born.shift()
      const oldest = Math.max(born[0]?.start ?? cursor, cursor - dust)
      alive = cursor - oldest
      put([count, now.length, shown], oldest % dust)
      u[o] = alive
      device.queue.writeBuffer(ubo, 0, u)
      device.queue.writeBuffer(visible, 0, NONE_VISIBLE)
      last = pos
    },
    compute(p) {
      if (!isLandKnown) measureLand(p, CELLS * CELLS)
      isLandKnown = true
      snow.step(p, Math.max(64, shown))
      if (alive) motes.step(p, alive)
      if (chimneys.length) smoke.step(p, smoke.count)
    },
    blend(p, kind) {
      const isMirror = kind === 'refl'
      if (smokeT > 0)
        smoke.draw(
          p,
          kind,
          isMirror
            ? smoke.count / 2
            : Math.min(chimneys.length, CHIMNEYS) * PUFFS
        )
      snow.use(p, kind)
      p.drawIndirect(visible, isMirror ? 16 : 0)
      if (!alive) return
      motes.use(p, kind)
      p.draw(4, isMirror ? alive >> 2 : alive)
    },
  }
}
