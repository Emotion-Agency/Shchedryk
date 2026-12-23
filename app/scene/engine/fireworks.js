import { v3, clamp, smoothstep, lerp, rng } from './math.js'
import { terrainH } from './world.js'
import { BLEND } from './gpu.js'

const CAP = 122880
const SHELLS = 96
const FRESH = 16
const POINTS = 16384
const PUFFS = 40
const SHELL_F = 28
const STRIDE = 3
const STREAK_BYTES = 48
const NONE_VISIBLE = new Uint32Array([4, 0, 0, 0, 4, 0, 0, 0])
const BAR = 180 / 164
const E = BAR / 6

const PALETTE = {
  gold: { a: [1.0, 0.5, 0.13], b: [1.0, 0.1, 0.07] },
  carmine: { a: [1.0, 0.055, 0.075], b: [1.0, 0.62, 0.24] },
  ice: { a: [0.26, 0.56, 1.0], b: [1.0, 0.86, 0.68] },
  warm: { a: [1.0, 0.76, 0.48], b: [0.34, 0.62, 1.0] },
  emerald: { a: [0.07, 0.8, 0.3], b: [1.0, 0.6, 0.2] },
}

const KIND = {
  rocket: {
    id: 1,
    stars: 1,
    nodes: 44,
    sparks: 260,
    r: 1,
    life: 1,
    drag: 3,
    fall: 9,
    tail: 0.42,
    w: 0.13,
    lum: 11,
    last: 1.1,
  },
  peony: {
    id: 2,
    stars: 260,
    nodes: 13,
    sparks: 0,
    r: 25,
    life: 2.1,
    drag: 2.5,
    fall: 8,
    tail: 0.24,
    w: 0.17,
    lum: 20,
    last: 0,
    flash: 1.9,
    glow: 0.8,
  },
  willow: {
    id: 3,
    stars: 130,
    nodes: 28,
    sparks: 1500,
    r: 33,
    life: 4.2,
    drag: 1.35,
    fall: 7.0,
    tail: 1.35,
    w: 0.12,
    lum: 10,
    last: 1.7,
    flash: 1.3,
    glow: 1.8,
  },
  crackle: {
    id: 4,
    stars: 190,
    nodes: 8,
    sparks: 2400,
    r: 24,
    life: 1.45,
    drag: 2.3,
    fall: 7,
    tail: 0.24,
    w: 0.14,
    lum: 11,
    last: 1.7,
    flash: 1.6,
    glow: 0.9,
  },
  ring: {
    id: 5,
    stars: 150,
    nodes: 12,
    sparks: 0,
    r: 25,
    life: 1.9,
    drag: 2.3,
    fall: 7,
    tail: 0.22,
    w: 0.17,
    lum: 20,
    last: 0,
    flash: 1.6,
    glow: 0.7,
  },
  star: {
    id: 6,
    stars: 316,
    nodes: 9,
    sparks: 0,
    r: 27,
    life: 2.3,
    drag: 2.3,
    fall: 4.5,
    tail: 0.15,
    w: 0.17,
    lum: 20,
    last: 0,
    flash: 1.7,
    glow: 0.9,
  },
  wheat: {
    id: 7,
    stars: 84,
    nodes: 24,
    sparks: 1120,
    r: 36,
    life: 2.7,
    drag: 1.7,
    fall: 2.6,
    tail: 1.05,
    w: 0.13,
    lum: 10,
    last: 1.8,
    flash: 1.4,
    glow: 1.3,
  },
  text: {
    id: 8,
    stars: 0,
    nodes: 1,
    sparks: 2600,
    r: 1,
    life: 1,
    drag: 1.4,
    fall: 9,
    tail: 0.1,
    w: 0.17,
    lum: 8,
    last: 5,
  },
}

const SHARED = `
struct Shell {
  pos: vec3f,
  age: f32,
  aim: vec3f,
  power: f32,
  colA: vec3f,
  lum: f32,
  colB: vec3f,
  seed: f32,
  speed: f32,
  life: f32,
  drag: f32,
  fall: f32,
  tail: f32,
  w: f32,
  last: f32,
  loose: f32,
  kind: u32,
  start: u32,
  stars: u32,
  nodes: u32,
};

struct Params {
  shells: array<Shell, ${SHELLS}>,
  fresh: array<vec4u, ${FRESH / 4}>,
  tail: u32,
  live: u32,
  freshCount: u32,
  stride: u32,
  now: f32,
  dt: f32,
  a: f32,
  b: f32
};

struct Spark {
  pos: vec3f,
  d: f32,
  vel: vec3f,
  life: f32,
  seed: f32,
  tint: f32,
  info: u32,
  count: u32
};

const NODE = 1u;
const HEAD = 2u;
const LOOSE = 3u;
const LETTER = 4u;
const SNOW = 5u;
const CORE = 6u;
const ROCKET = 1u;
const PEONY = 2u;
const WILLOW = 3u;
const CRACKLE = 4u;
const RING = 5u;
const STAR = 6u;
const WHEAT = 7u;
const TEXT = 8u;
@group(1) @binding(0) var<uniform> U: Params;
const CAP = ${CAP}u;
`

const SIM = `${SHARED}
@group(1) @binding(1) var<storage, read_write> A: array<Spark>;
@group(1) @binding(2) var<storage, read> T: array<vec4f>;
const ASSEMBLE = 1.7;

fn ball(h: vec2f) -> vec3f {
  let a = h.x * 6.28318;
  let z = h.y * 2.0 - 1.0;
  let s = sqrt(max(0.0, 1.0 - z * z));
  return vec3f(cos(a) * s, z, sin(a) * s);
}

fn spiral(k: f32, n: f32) -> vec3f {
  return ball(vec2f(fract(k * 0.61803399), (k + 0.5) / n));
}

fn turn(v: vec3f, a: vec3f) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  var p = vec3f(v.x * c.z - v.y * s.z, v.x * s.z + v.y * c.z, v.z);
  p = vec3f(p.x, p.y * c.x - p.z * s.x, p.y * s.x + p.z * c.x);
  return vec3f(p.x * c.y + p.z * s.y, p.y, -p.x * s.y + p.z * c.y);
}

struct Star {
  v: vec3f,
  tint: f32,
  life: f32
};

fn starOf(S: Shell, s: u32) -> Star {
  let k = f32(s);
  let n = f32(S.stars);
  let h = hash33(vec3f(k, S.seed * 91.7, 5.0));
  let g = hash33(vec3f(S.seed * 57.3, k, 9.0));
  let r3 = S.seed * vec3f(6.2, 40.1, 17.7);
  var o: Star;
  o.life = S.life * (0.88 + 0.20 * h.z);
  o.tint = 0.0;
  let heart = u32(n * 0.74);
  if (S.kind == ROCKET) {
    o.life = S.life;
    return o;
  }
  if (S.kind == PEONY) {
    if (s < heart) {
      o.v = spiral(k, n * 0.74) * (0.96 + 0.07 * h.x);
    } else {
      o.v = spiral(k - n * 0.74, n * 0.26) * (0.43 + 0.05 * h.x);
      o.tint = 1.0;
      o.life *= 0.86;
    }
    o.v = turn(o.v, r3);
  }
  if (S.kind == WILLOW) {
    let q = turn(spiral(k, n), vec3f(0.0, r3.y, 0.0));
    o.v = vec3f(q.x, q.y * 0.80 + 0.26, q.z) * (0.72 + 0.34 * h.x);
  }
  if (S.kind == CRACKLE) {
    o.v = turn(spiral(k, n), r3) * (0.55 + 0.50 * sqrt(h.x));
    o.life *= 0.82 + 0.3 * h.y;
  }
  if (S.kind == RING) {
    if (s < heart) {
      let a = k / f32(heart) * 6.28318;
      o.v = turn(vec3f(cos(a), sin(a), 0.0) * (0.985 + 0.03 * h.x), S.aim);
    } else {
      o.v = spiral(k - n * 0.74, n * 0.26) * (0.36 + 0.05 * h.x);
      o.tint = 1.0;
    }
  }
  if (S.kind == STAR) {
    let edge = u32(n * 0.76);
    var q: vec2f;
    var a: f32;
    if (s < edge) {
      let x = k / f32(edge) * 16.0;
      let i = floor(x);
      let f = x - i;
      let up = i % 2.0;
      let a0 = i * 0.392699;
      let a1 = a0 + 0.392699;
      let R0 = mix(1.0, 0.5412, up);
      let R1 = mix(0.5412, 1.0, up);
      q = mix(vec2f(sin(a0), cos(a0)) * R0, vec2f(sin(a1), cos(a1)) * R1, f);
    } else {
      let m = s - edge;
      a = (f32(m % 8u) + 0.5) * 0.785398;
      let rows = f32((S.stars - edge) / 8u);
      q = vec2f(sin(a), cos(a)) * 0.5412 * (f32(m / 8u) + 0.35) / rows;
      o.tint = 1.0;
    }
    o.v = turn(vec3f(q, (h.x - 0.5) * 0.03), S.aim);
    o.life = S.life * (0.94 + 0.10 * h.z);
  }
  if (S.kind == WHEAT) {
    let ears = u32(n * 0.58);
    let straw = u32(n * 0.80);
    if (s < ears) {
      let x = (k + 0.5) / f32(ears) * 2.0 - 1.0;
      let a = x * 0.66 + (h.x - 0.5) * 0.05;
      o.v = vec3f(sin(a), cos(a), (h.y - 0.5) * 0.55) * (1.02 - 0.26 * x * x) * (0.86 + 0.20 * h.z);
    } else if (s < straw) {
      let x = (f32(s - ears) + 0.5) / f32(straw - ears) * 2.0 - 1.0;
      let a = x * 0.50;
      o.v = vec3f(sin(a), -cos(a), (h.y - 0.5) * 0.4) * (0.34 + 0.05 * h.z);
      o.life *= 0.8;
    } else {
      let a = f32(s - straw) / f32(S.stars - straw) * 6.28318;
      o.v = vec3f(cos(a), sin(a) * 0.16, sin(a)) * 0.075;
      o.tint = 1.0;
    }
    o.v = turn(o.v, S.aim);
  }
  o.v *= S.speed;
  return o;
}

fn airAt(p: vec3f) -> vec3f {
  let q = p * 0.055;
  let t = U.now * 0.22;
  let a = sin(q.zxy * 1.0 + vec3f(t, 1.7 - t, 3.1 + t)) + cos(q.yzx * 1.3 - vec3f(t * 1.3, 0.4, t));
  let b = sin(p.yzx * 0.21 + a * 1.1 + t * 2.3);
  return F.wind * 1.5 + a * 0.55 + b * 0.45;
}

fn climb(S: Shell, t: f32) -> vec3f {
  let q = clamp(t / S.life, 0.0, 1.0);
  let up = 1.0 - pow(1.0 - q, 1.9);
  let a = t * 9.0 + S.seed * 40.0;
  let w = 0.75 * sqrt(q) * (1.0 - q * q);
  return vec3f(mix(S.aim.xz, S.pos.xz, q) + vec2f(sin(a) + 0.5 * sin(a * 2.3), cos(a * 0.87)) * w,
    0.0).xzy + vec3f(0.0, mix(S.aim.y, S.pos.y, up), 0.0);
}

fn letter(S: Shell, p: Spark, t: f32) -> vec3f {
  let i = u32(p.tint);
  let q = S.pos + vec3f(T[i].xy, 0.0);
  let u = clamp((t - p.d) / ASSEMBLE, 0.0, 1.0);
  let k = 1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u);
  let h = hash33(vec3f(f32(p.count), S.seed * 77.0, 2.0));
  let side = select(-1.0, 1.0, h.x > 0.5);
  let away = vec3f(side * (16.0 + 26.0 * h.y) - T[i].x * 0.35, -30.0 - 12.0 * h.z,
    (h.y - 0.3) * 26.0) * (1.0 - k);
  let a = side * (1.0 - k) * (1.5 + 0.7 * h.z);
  let c = cos(a);
  let s = sin(a);
  let live = sin(q.xyx * vec3f(1.9, 2.3, 1.3) + U.now * vec3f(2.1, 1.7, 1.3) + p.seed * 6.28)
    * 0.055 * smoothstep(0.8, 1.0, u);
  return q + vec3f(away.x * c - away.y * s, away.x * s + away.y * c, away.z) + live;
}

fn birth(id: u32, j: u32) -> Spark {
  let S = U.shells[id];
  var p: Spark;
  let m = S.stars * S.nodes;
  let h = hash33(vec3f(f32(j), S.seed * 333.0, 1.0));
  p.count = j;
  p.pos = S.pos;
  if (S.kind == TEXT) {
    if (j < S.stars) {
      p.info = id | (LETTER << 8u);
      p.seed = h.x;
      p.tint = S.aim.x + f32(j);
      p.d = T[u32(p.tint)].z * 0.9 + h.y * 0.45;
    } else {
      p.info = id | (LETTER << 8u);
      p.seed = h.x;
      p.tint = S.aim.x + floor(h.y * f32(S.stars));
      for (var k = 1.0; k < 3.0; k += 1.0) {
        let o = S.aim.x + floor(fract(h.y * 97.0 * k + h.x * 13.0) * f32(S.stars));
        if (T[u32(o)].y < T[u32(p.tint)].y) {
          p.tint = o;
        }
      }
      p.d = -1.0 - ASSEMBLE - 1.2 - h.z * max(S.life - ASSEMBLE - 1.4, 0.1);
    }
    p.pos = letter(S, p, 0.0);
    return p;
  }
  if (j >= m + u32(S.loose)) {
    p.info = id | (CORE << 8u);
    p.life = 0.16;
    return p;
  }
  let s = j % S.stars;
  let star = starOf(S, s);
  p.vel = star.v;
  p.tint = star.tint;
  p.seed = hash11(f32(s) * 1.37 + S.seed * 71.0);
  if (j < m) {
    let k = j / S.stars;
    let x = f32(k) / f32(S.nodes - 1u);
    p.life = star.life;
    p.d = star.life * select(pow(x, 1.55), x, S.kind == ROCKET);
    p.info = id | (select(NODE, HEAD, k == S.nodes - 1u) << 8u);
    p.count = S.stars;
  } else {
    p.info = id | (LOOSE << 8u);
    p.life = S.last * (0.25 + 0.75 * h.y * h.y);
    p.d = star.life * h.x;
    if (S.kind == CRACKLE) {
      p.d = star.life * (0.72 + 0.42 * h.x);
      p.seed = h.z;
    }
    if (S.kind == WHEAT) {
      let ears = u32(f32(S.stars) * 0.58);
      let e = starOf(S, (j - m) % ears);
      let row = f32((j - m) / ears);
      let rows = floor(S.loose / f32(ears));
      let x = mix(0.52, 0.985, (row + 0.3 * h.x) / rows);
      p.vel = e.v;
      p.d = -log(1.0 - x * (1.0 - exp(-S.drag * e.life))) / S.drag;
      p.life = 1.15 + 0.7 * h.y;
      p.tint = 0.0;
      p.seed = row * 0.5;
    }
  }
  if (S.kind == ROCKET) {
    p.pos = S.aim;
  }
  return p;
}

@compute @workgroup_size(64) fn sim(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.live) {
    return;
  }
  let i = (U.tail + g.x) % CAP;
  var p = A[i];
  var dt = U.dt;
  for (var k = 0u; k < U.freshCount; k++) {
    let id = U.fresh[k / 4u][k % 4u];
    let j = (i + CAP - U.shells[id].start) % CAP;
    let S = U.shells[id];
    if (j < S.stars * S.nodes + u32(S.loose) + 1u) {
      p = birth(id, j);
      dt = S.age;
    }
  }
  if (p.info == 0u) {
    return;
  }
  let S = U.shells[p.info & 255u];
  let mode = p.info >> 8u;
  let t = S.age;
  let key = vec3f(f32(p.count), f32(i % 4096u), S.seed * 213.0);
  if (mode == LETTER) {
    let ember = p.d < 0.0;
    let h = hash33(key);
    let go = select(S.life + 0.42 * h.x * h.x + abs(T[u32(p.tint)].x) * 0.004, -p.d - 1.0, ember);
    var q = p;
    if (ember) {
      q.d = 0.0;
    }
    let a = letter(S, q, min(t, go));
    let b = letter(S, q, min(t, go) - 0.05);
    p.pos = a;
    p.vel = (a - b) * 20.0;
    if (t >= go) {
      let out = normalize(p.pos - S.pos + (h - 0.5) * vec3f(16.0, 16.0, 26.0));
      let snow = !ember && h.y > 0.52;
      p.seed = h.z;
      p.d = t;
      p.tint = 0.0;
      p.info = (p.info & 255u) | (select(LOOSE, SNOW, snow) << 8u);
      p.life = select(1.2 + 1.7 * h.y, 3.0 + 2.0 * h.z, snow);
      if (ember) {
        p.vel = (h - 0.5) * vec3f(2.2, 1.0, 1.6);
      } else {
        p.vel = out * (12.0 + 36.0 * h.z) + vec3f(0.0, 6.0, 0.0);
      }
    }
    A[i] = p;
    return;
  }
  let age = t - p.d;
  if (mode == CORE) {
    if (t > p.life) {
      p.info = 0u;
    }
    A[i] = p;
    return;
  }
  let ends = select(p.life, S.tail * 2.8, mode <= HEAD);
  if (age > ends) {
    p.info = 0u;
    A[i] = p;
    return;
  }
  if (age < 0.0 && S.kind == ROCKET) {
    let a = climb(S, t);
    p.vel = (a - climb(S, t - 0.02)) * 50.0;
    p.pos = a;
    A[i] = p;
    return;
  }
  var drag = S.drag;
  var fall = S.fall;
  let air = airAt(p.pos);
  if (age >= 0.0) {
    if (age - dt < 0.0) {
      let h = hash33(key);
      if (mode <= HEAD) {
        p.vel = p.vel * 0.10 + (h - 0.5) * 0.35;
      } else if (S.kind == CRACKLE) {
        p.vel = p.vel * 0.3 + ball(h.xy) * (2.0 + 6.5 * h.z);
      } else if (S.kind == WHEAT) {
        let d = normalize(p.vel + 1e-4);
        let side = normalize(cross(d, vec3f(0.0, 0.0, 1.0)))
          * select(-1.0, 1.0, p.seed > floor(p.seed) + 0.25);
        p.vel = d * 5.4 + side * 3.6 + vec3f(0.0, 0.0, h.x - 0.5) * 3.0;
        p.seed = h.z;
      } else if (S.kind == ROCKET) {
        p.vel = p.vel * 0.05 + ball(h.xy) * (0.4 + 4.0 * h.z * h.z);
        p.seed = h.z;
      } else {
        p.vel = p.vel * 0.16 + ball(h.xy) * (0.2 + 1.3 * h.z * h.z);
        p.seed = h.z;
      }
    }
    if (mode <= HEAD) {
      drag = 2.6;
      fall = 1.6;
    } else if (mode == SNOW) {
      drag = 1.9;
      fall = 2.6;
    } else if (S.kind == WHEAT) {
      drag = 3.4;
      fall = 1.4;
    } else if (S.kind == CRACKLE) {
      drag = 2.9;
      fall = 6.0;
    } else {
      drag = 1.7;
      fall = 6.5;
    }
  }
  let e = exp(-drag * dt);
  let term = air * select(1.0, 0.35, age < 0.0) - vec3f(0.0, fall / drag, 0.0);
  let rel = p.vel - term;
  p.pos += term * dt + rel * (1.0 - e) / drag;
  p.vel = term + rel * e;
  A[i] = p;
}`

const SHOW = `${SHARED}
struct Streak {
  a: vec3f,
  sideX: f32,
  b: vec3f,
  sideY: f32,
  col: vec3u,
  disc: f32
};

struct Draw {
  corners: u32,
  count: atomic<u32>,
  firstVertex: u32,
  firstInstance: u32
};

@group(1) @binding(1) var<storage, read> A: array<Spark>;
@group(1) @binding(2) var<storage, read_write> Q: array<Streak>;
@group(1) @binding(3) var<storage, read_write> D: array<Draw, 2>;

const EMBER = vec3f(1.0, 0.13, 0.025);

fn cooled(base: vec3f) -> vec3f {
  return mix(base, EMBER, 0.75 * sat(base.r - base.b));
}

fn starLight(S: Shell, p: Spark, u: f32) -> vec3f {
  let base = mix(S.colA, S.colB, p.tint);
  let hot = mix(base, vec3f(1.0, 0.90, 0.74), 0.62) * 1.6;
  var c = mix(hot, base, smoothstep(0.02, 0.17, u));
  c = mix(c, cooled(base) * 0.20, smoothstep(0.55, 0.98, u));
  return c * S.lum * (0.62 + 0.76 * p.seed) * (1.0 - smoothstep(0.94, 1.0, u));
}

fn nodeLight(S: Shell, p: Spark) -> vec3f {
  let a = max(S.age - p.d, 0.0);
  let u = min(max(p.d, 0.0), S.age) / p.life;
  let k = a / S.tail;
  let c = starLight(S, p, min(u, 0.93));
  let base = mix(S.colA, S.colB, p.tint);
  let l = lum(c) / lum(base);
  let cold = mix(mix(c, base * l, smoothstep(0.0, 0.5, k)), cooled(base) * l,
    smoothstep(0.6, 2.4, k));
  var f = 0.25 * exp(-k) * (1.0 - smoothstep(1.6, 2.8, k));
  if (S.kind == WILLOW || S.kind == WHEAT) {
    f *= 0.55 + 0.9 * hash11(p.d * 311.0 + p.seed * 97.0);
  }
  return cold * f;
}

fn put(a: vec3f, b: vec3f, side: vec2f, near: vec3f, far: vec3f, disc: f32, mirrored: bool) {
  let e = abs(side);
  if (all(near + far <= vec3f(0.0)) || any((a.xy - e > a.zz) & (b.xy - e > b.zz))
    || any((a.xy + e < -a.zz) & (b.xy + e < -b.zz))) {
    return;
  }
  let k = u32(mirrored);
  let slot = k * CAP + atomicAdd(&D[k].count, 1u);
  Q[slot] = Streak(a, side.x, b, side.y,
    vec3u(pack2x16float(near.rg), pack2x16float(vec2f(near.b, far.r)), pack2x16float(far.gb)),
    disc);
}

fn show(i: u32, gain: f32, mirrored: bool) {
  let p = A[i];
  let flip = vec3f(1.0, select(1.0, -1.0, mirrored), 1.0);
  let res = select(F.res, ceil(F.res * 0.5), mirrored);
  let squeeze = vec2f(F.res.x * res.y / (F.res.y * res.x), 1.0);
  let lens = squeeze * vec2f(length(vec3f(F.viewProj[0].x, F.viewProj[1].x, F.viewProj[2].x)),
    length(vec3f(F.viewProj[0].y, F.viewProj[1].y, F.viewProj[2].y)));
  let here = F.viewProj * vec4f(p.pos * flip, 1.0);
  let z = here.w;
  if (p.info == 0u || z < 1.0 || (mirrored && p.pos.y < 0.0)) {
    return;
  }
  let at = vec3f(here.xy * squeeze, z);
  let S = U.shells[p.info & 255u];
  let mode = p.info >> 8u;
  let age = S.age - p.d;
  let px = 2.0 * z / (res.y * lens.y);
  if (mode == NODE) {
    if (age < 0.0) {
      return;
    }
    let n = A[(i + p.count) % CAP];
    let d = (n.pos - p.pos) * flip;
    let l2 = vec2f(dot(d, F.camRight), dot(d, F.camUp));
    let l = length(l2);
    if (l < 1e-3) {
      return;
    }
    let r = S.w * 0.5;
    let rr = max(r, 0.68 * px);
    let next = F.viewProj * vec4f(n.pos * flip, 1.0);
    put(at, vec3f(next.xy * squeeze, next.w), vec2f(-l2.y, l2.x) / l * rr * lens,
      nodeLight(S, p) * r / rr * gain, nodeLight(S, n) * r / rr * gain, 0.0, mirrored);
    return;
  }
  var r = S.w;
  var c = vec3f(0.0);
  var shutter = 0.012;
  if (mode == HEAD) {
    if (age > 0.0) {
      return;
    }
    c = starLight(S, p, S.age / p.life);
  } else if (mode == CORE) {
    let u = S.age / p.life;
    r = (0.5 + 1.1 * sqrt(u)) * S.power;
    c = mix(vec3f(1.0, 0.92, 0.80), S.colA, u) * 34.0 * (1.0 - u) * (1.0 - u);
    shutter = 0.0;
  } else if (mode == LETTER) {
    if (p.d < 0.0) {
      return;
    }
    let u = (S.age - p.d) / 1.7;
    if (u <= 0.0) {
      return;
    }
    let there = smoothstep(0.75, 1.05, u);
    let w = sin(p.pos.x * 0.21 - U.now * 2.3 + p.pos.y * 0.12) * 0.5 + 0.5;
    let tw = pow(hash11(p.seed * 319.0 + floor(U.now * 11.0 + p.seed * 7.0)), 14.0);
    c = mix(S.colA, vec3f(1.0, 0.88, 0.70),
      0.05 + 0.6 * tw + 0.22 * w * w * w + 0.3 * (1.0 - there)) * S.lum
      * mix(0.9, 0.30 + 0.95 * p.seed * p.seed + 0.75 * w * w * w + 4.5 * tw, there)
      * smoothstep(0.0, 0.25, u);
    shutter = 0.075;
  } else {
    if (age < 0.0) {
      return;
    }
    let u = age / p.life;
    r *= 0.62;
    shutter = 0.022;
    let f = hash11(p.seed * 713.0 + floor(U.now * 24.0 + p.seed * 9.0));
    if (mode == SNOW) {
      c = vec3f(0.55, 0.76, 1.0) * (1.6 + 9.0 * pow(f, 12.0)) * (1.0 - u);
      r = 0.13;
    } else if (S.kind == CRACKLE) {
      let big = hash11(p.seed * 517.0);
      c = mix(vec3f(1.0, 0.78, 0.44), S.colA * vec3f(1.0, 0.72, 0.45), u * 0.7) * S.lum
        * (0.35 + 11.0 * pow(big, 6.0)) * step(0.62, f) * (1.0 - u * u);
      r = S.w * (0.6 + 0.6 * big);
    } else if (S.kind == WHEAT) {
      c = mix(vec3f(1.0, 0.72, 0.34), S.colA, smoothstep(0.0, 0.3, u)) * S.lum * (0.55 + 0.6 * f)
        * (1.0 - u) * (1.0 - 0.7 * u);
      r = S.w;
    } else {
      if (S.kind == TEXT) {
        r = S.w * 0.8;
      }
      c = mix(mix(vec3f(1.0, 0.74, 0.40), S.colA, smoothstep(0.0, 0.25, u)), EMBER * 0.5,
        smoothstep(0.3, 1.0, u)) * S.lum * (0.25 + 4.0 * f * f * f) * (1.0 - u) * 1.3;
    }
  }
  let rr = max(r, 0.80 * px);
  let v = vec2f(dot(p.vel * flip, F.camRight), dot(p.vel * flip, F.camUp));
  let sp = length(v);
  let dir = select(vec2f(0.0, 1.0), v / max(sp, 1e-4), sp > 1e-3);
  let ra = rr + sp * shutter * 0.5;
  let light = c * (r * r) / (rr * mix(rr, ra, 0.7)) * gain;
  put(at + vec3f(dir * (rr - 2.0 * ra) * lens, 0.0), at + vec3f(dir * rr * lens, 0.0),
    vec2f(-dir.y, dir.x) * rr * lens, light, light, 1.0, mirrored);
}

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= U.live) {
    return;
  }
  let i = (U.tail + g.x) % CAP;
  show(i, 1.0, false);
  if (g.x % U.stride == 0u) {
    show(i, f32(U.stride), true);
  }
}`

const DRAW = `
struct O {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) col: vec3f
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f,
  @location(2) near: vec4f, @location(3) far: vec2f, @location(4) disc: f32) -> O {
  let ahead = (vi & 1u) == 1u;
  let end = select(a, b, ahead);
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  return O(vec4f(end.xy + vec2f(a.w, b.w) * q.y, F.near, end.z), vec2f(q.x * disc, q.y),
    select(near.rgb, vec3f(near.a, far), ahead));
}

@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv);
  return vec4f(i.col * exp(-r2 * 2.6) * smoothstep(1.0, 0.6, r2), 0.0);
}`

const SMOKE = `
struct Puff {
  pos: vec3f,
  r: f32,
  col: vec3f,
  seed: f32
};

@group(1) @binding(0) var<uniform> P: array<Puff, ${PUFFS}>;

struct O {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) k: vec4f
};

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) i: u32) -> O {
  var o: O;
  let p = P[i];
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  o.pos = F.viewProj * vec4f(p.pos + (F.camRight * q.x + F.camUp * q.y) * p.r, 1.0);
  o.uv = q;
  o.k = vec4f(p.col, p.seed);
  return o;
}

@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0) {
    discard;
  }
  let q = i.uv * 0.33 + vec2f(i.k.w, i.k.w * 7.3);
  let w = textureSampleLevel(tNoise, sWrap, q * 0.6 + 0.3, 0.0).g;
  let n = textureSampleLevel(tNoise, sWrap, q + vec2f(w, -w) * 0.22, 0.0).g;
  let b = 1.0 - r2;
  return vec4f(i.k.rgb * b * b * smoothstep(0.36, 0.80, n + 0.22 * b) * 1.6, 0.0);
}`

function samplePoints(text, width, font) {
  const px = 110
  const fnt = `700 ${px}px ${font}`
  const mk = (w, h) =>
    globalThis.OffscreenCanvas
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), {
          width: w,
          height: h,
        })
  let g = mk(8, 8).getContext('2d')
  g.font = fnt
  const m = g.measureText(text)
  const l = m.actualBoundingBoxLeft
  const asc = m.actualBoundingBoxAscent
  const W = Math.ceil(l + m.actualBoundingBoxRight) + 4
  const H = Math.ceil(asc + m.actualBoundingBoxDescent) + 4
  g = mk(W, H).getContext('2d', { willReadFrequently: true })
  g.font = fnt
  g.fillStyle = '#fff'
  g.fillText(text, l + 2, asc + 2)
  const d = g.getImageData(0, 0, W, H).data
  const on = (x, y) =>
    x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 127
  const edge = []
  const fill = []
  const r = rng(2027)
  const k = width / (W - 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (on(x, y))
        (on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1)
          ? fill
          : edge
        ).push([x + r() - 0.5, y + r() - 0.5])
  for (const a of [edge, fill])
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
  const count = clamp(((edge.length + fill.length) * k * k) / 0.115, 900, 5200)
  const gap = Math.sqrt((0.7 * (edge.length + fill.length)) / count)
  const C = Math.ceil(W / gap) + 1
  const cells = new Map()
  const out = []
  const put = (p, s) => {
    const cx = Math.floor(p[0] / gap)
    const cy = Math.floor(p[1] / gap)
    for (let y = -1; y < 2; y++)
      for (let x = -1; x < 2; x++) {
        const c = cells.get((cy + y) * C + cx + x)
        if (c)
          for (const o of c)
            if ((o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2 < s * s) return
      }
    const c = cells.get(cy * C + cx)
    c ? c.push(p) : cells.set(cy * C + cx, [p])
    out.push(p)
  }
  for (const p of edge) put(p, gap * 0.92)
  for (const p of fill) put(p, gap)
  return {
    points: out.map(([x, y]) => [(x - W / 2) * k, (H / 2 - y) * k, x / W, r()]),
    height: (H - 4) * k,
  }
}

export async function createFireworks(
  ctx,
  {
    font = '"Bona Nova", "Playfair Display", Georgia, "Times New Roman", serif',
  } = {}
) {
  const { device } = ctx
  const V = GPUShaderStage
  const B = GPUBufferUsage
  const HEAD_F = SHELLS * SHELL_F
  const UF = HEAD_F + FRESH + 8
  const f = new Float32Array(UF)
  const u32 = new Uint32Array(f.buffer)
  const ubo = ctx.empty(UF * 4, B.UNIFORM | B.COPY_DST, 'fireworks')
  const sparks = ctx.empty(CAP * 48, B.STORAGE, 'sparks')
  const streaks = ctx.empty(
    (CAP + CAP / STRIDE) * STREAK_BYTES,
    B.STORAGE | B.VERTEX,
    'streaks'
  )
  const visible = ctx.empty(
    NONE_VISIBLE.byteLength,
    B.STORAGE | B.INDIRECT | B.COPY_DST,
    'streaks visible'
  )
  const targets = ctx.empty(POINTS * 16, B.STORAGE | B.COPY_DST, 'letters')
  const pf = new Float32Array(PUFFS * 8)
  const pbo = ctx.empty(pf.byteLength, B.UNIFORM | B.COPY_DST, 'burst smoke')
  const L = list =>
    device.createBindGroupLayout({
      entries: list.map(([visibility, buffer], binding) => ({
        binding,
        visibility,
        buffer,
      })),
    })
  const G = (layout, ...b) =>
    device.createBindGroup({
      layout,
      entries: b.map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    })
  const simL = L([
    [V.COMPUTE, {}],
    [V.COMPUTE, { type: 'storage' }],
    [V.COMPUTE, { type: 'read-only-storage' }],
  ])
  const showL = L([
    [V.COMPUTE, {}],
    [V.COMPUTE, { type: 'read-only-storage' }],
    [V.COMPUTE, { type: 'storage' }],
    [V.COMPUTE, { type: 'storage' }],
  ])
  const smokeL = L([[V.VERTEX, {}]])
  const shape = {
    blend: BLEND.add,
    depthWrite: false,
    topology: 'triangle-strip',
  }
  const [sim, show, paint, smoke] = await Promise.all([
    ctx.compute(ctx.shader(SIM, 'fireworks sim'), 'sim', [simL], 'fireworks'),
    ctx.compute(
      ctx.shader(SHOW, 'fireworks show'),
      'main',
      [showL],
      'fireworks show'
    ),
    ctx.pipelines({
      label: 'fireworks',
      module: ctx.shader(DRAW, 'fireworks'),
      buffers: [
        {
          arrayStride: STREAK_BYTES,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
            { shaderLocation: 2, offset: 32, format: 'float16x4' },
            { shaderLocation: 3, offset: 40, format: 'float16x2' },
            { shaderLocation: 4, offset: 44, format: 'float32' },
          ],
        },
      ],
      ...shape,
    }),
    ctx.pipelines({
      label: 'burst smoke',
      module: ctx.shader(SMOKE, 'burst smoke'),
      layouts: [smokeL],
      refl: false,
      ...shape,
    }),
  ])
  const simG = G(simL, ubo, sparks, targets)
  const showG = G(showL, ubo, sparks, streaks, visible)
  const smokeG = G(smokeL, pbo)

  const shells = Array(SHELLS).fill(null)
  const rnd = Math.random
  const wide = a => (rnd() - 0.5) * 2 * a
  let clock = 0
  let cursor = 0
  let tail = 0
  let live = 0
  let letters = 0
  const blocks = []
  const events = []
  let fresh = []
  let flashes = []
  let puffs = []
  const at = (t, run) => {
    events.push({ t, run })
    events.sort((a, b) => a.t - b.t)
  }
  const pal = p =>
    typeof p === 'object' && p
      ? { a: p.a ?? p, b: p.b ?? p.a ?? p }
      : (PALETTE[p] ?? PALETTE.gold)

  function ignite(
    kind,
    pos,
    {
      t0,
      from = [0, 0, 0],
      palette = 'gold',
      power = 1,
      life,
      stars,
      speed,
      lasts,
    }
  ) {
    const K = KIND[kind]
    const n = stars ?? K.stars
    const loose = K.sparks
    const count = n * K.nodes + loose + 1
    const L = life ?? K.life
    const until =
      t0 + (lasts ?? L * 1.08 + Math.max(K.tail * 2.9, K.last + 0.1))
    const c = pal(palette)
    let id = shells.findIndex(s => !s || s.until < clock)
    if (id < 0)
      id = shells.reduce((m, s, i) => (s.until < shells[m].until ? i : m), 0)
    if (fresh.length >= FRESH) return
    shells[id] = { t0, until }
    fresh.push(id)
    blocks.push({ start: cursor, until })
    const o = id * SHELL_F
    f.set(
      [
        ...pos,
        0,
        ...from,
        power,
        ...c.a,
        K.lum,
        ...c.b,
        rnd(),
        speed ?? K.r * power * K.drag,
        L,
        K.drag,
        K.fall,
        K.tail,
        K.w * lerp(1, power, 0.4),
        K.last,
        loose,
      ],
      o
    )
    u32.set([K.id, cursor % CAP, n, K.nodes], o + 24)
    cursor += count
  }
  const flash = (pos, palette, level, glow, attack = 0.035) =>
    flashes.push({
      pos,
      col: pal(palette).a,
      level,
      glow,
      attack,
      t0: clock,
      now: 0,
    })
  function burst(kind, pos, palette, power, t0) {
    const K = KIND[kind]
    const tilt =
      kind === 'ring'
        ? [wide(1.0), wide(0.7), 0]
        : kind === 'star'
          ? [wide(0.16), wide(0.22), wide(0.14)]
          : [wide(0.05), wide(0.2), wide(0.07)]
    ignite(kind, pos, { t0, palette, power, from: tilt })
    flash(pos, palette, K.flash * power, K.glow)
    api.onBurst?.(kind, pos, power)
    for (let i = 0; i < 4; i++) {
      const r = K.r * power * 0.42
      puffs.push({
        pos: [pos[0] + wide(r), pos[1] + wide(r * 0.7), pos[2] + wide(r)],
        r: r * (0.8 + 0.5 * rnd()),
        t0: t0 + 0.1,
        seed: rnd(),
      })
    }
    while (puffs.length > PUFFS) puffs.shift()
  }

  const sampled = new Map()
  const fontReady = text =>
    Promise.resolve(document.fonts?.load(`700 110px ${font}`, text)).catch(
      () => {}
    )
  const lettersOf = (text, width) => {
    const k = width + text
    if (!sampled.has(k)) sampled.set(k, samplePoints(text, width, font))
    return sampled.get(k)
  }
  fontReady('0123456789')

  const api = {
    onLaunch: null,
    onBurst: null,
    kinds: ['peony', 'willow', 'crackle', 'ring', 'star', 'wheat'],
    palettes: Object.keys(PALETTE),
    launch({
      x = 0,
      z = -90,
      y = 55 + rnd() * 30,
      kind = 'peony',
      palette = 'gold',
      power = 1,
      delay = 0,
      rise,
    } = {}) {
      if (!KIND[kind]?.flash) kind = 'peony'
      const fx = x * 0.86 + wide(5)
      const fz = z + wide(4)
      const g = terrainH(fx, fz)
      const T = rise ?? clamp(0.75 + (y - g) / 52, 1.2, 2.2)
      const t0 = clock + delay
      const pos = [x, y, z]
      at(t0, () => {
        ignite('rocket', pos, {
          t0,
          from: [fx, g + 1, fz],
          life: T,
          lasts: T + 1.7,
          palette: 'gold',
        })
        api.onLaunch?.(kind, pos, power)
      })
      at(t0 + T, () => burst(kind, pos, palette, power, t0 + T))
      return delay + T
    },
    salvo(name) {
      const s = SCORES[name]?.() ?? []
      const end = Math.max(0, ...s.map(q => q[0]))
      for (const [t, kind, palette, x, y, z, power = 1] of s) {
        const rise = clamp(0.75 + (y - 8) / 52, 1.2, Math.min(2.2, t))
        api.launch({ x, y, z, kind, palette, power, rise, delay: t - rise })
      }
      return end + 4
    },
    async prepare(text, width = 58) {
      await fontReady(text)
      lettersOf(text, width)
    },
    write(
      text,
      { center = [0, 47, -78], width = 58, hold = 6, palette = 'gold' } = {}
    ) {
      const { points, height } = lettersOf(text, width)
      const n = points.length
      if (!n) return 0
      if (letters + n > POINTS) letters = 0
      device.queue.writeBuffer(
        targets,
        letters * 16,
        new Float32Array(points.flat())
      )
      const first = letters
      const life = 2.9 + hold
      const pos = [...center]
      const t0 = clock
      letters += n
      at(t0, () => {
        ignite('text', pos, {
          t0,
          palette,
          stars: n,
          life,
          from: [first, width, height],
          lasts: life + 6,
        })
        flash(pos, palette, 0.62, life, 2.6)
      })
      at(t0 + life, () => {
        flash(pos, palette, 1.5, 0.9)
        api.onBurst?.('text', pos, 1)
      })
      return life
    },
    update(state, dt) {
      clock += dt
      fresh = []
      while (events.length && events[0].t <= clock) events.shift().run()
      while (blocks.length && blocks[0].until < clock) blocks.shift()
      tail = blocks.length ? Math.max(blocks[0].start, cursor - CAP) : cursor
      live = cursor - tail
      flashes = flashes
        .filter(q => {
          const a = clock - q.t0
          q.now =
            q.level *
            smoothstep(0, q.attack, a) *
            (q.attack > 1
              ? smoothstep(q.glow + 0.4, q.glow, a) *
                (0.92 + 0.08 * Math.sin(clock * 9) * Math.sin(clock * 5.3))
              : 0.66 * Math.exp(-a / 0.26) +
                0.34 *
                  Math.exp(-a / (0.7 * q.glow)) *
                  smoothstep(4 * q.glow, 2 * q.glow, a))
          return a < Math.max(q.attack, 4 * q.glow)
        })
        .sort((a, b) => b.now - a.now)
      for (let i = 0; i < 4; i++) {
        const q = flashes[i]
        const s = state.flashes[i]
        if (!q) {
          s.level = 0
          continue
        }
        s.pos = v3.lerp(q.pos, state.eye, 0.26)
        s.col = q.col.map(v => lerp(v, 0.8, 0.18))
        s.level = Math.min(q.now, 2)
        s.radius = 140
      }
      if (!live) {
        puffs = puffs.filter(p => clock - p.t0 < 9)
        if (!puffs.length) return
      }
      for (let i = 0; i < SHELLS; i++)
        if (shells[i]) f[i * SHELL_F + 3] = clock - shells[i].t0
      u32.set(fresh, HEAD_F)
      u32.set([tail % CAP, live, fresh.length, STRIDE], HEAD_F + FRESH)
      f.set([clock % 512, dt], HEAD_F + FRESH + 4)
      if (live) {
        device.queue.writeBuffer(ubo, 0, f)
        device.queue.writeBuffer(visible, 0, NONE_VISIBLE)
      }
      puffs = puffs.filter(p => clock - p.t0 < 9)
      puffs.forEach((p, i) => {
        const a = (clock - p.t0) / 9
        const w = state.wind
        const c = [0.003, 0.005, 0.009]
        for (let k = 0; k < 3; k++)
          p.pos[k] += (w[k] * 1.5 + (k === 1 ? 0.25 : 0)) * dt
        for (const q of flashes.slice(0, 6)) {
          const d =
            (q.pos[0] - p.pos[0]) ** 2 +
            (q.pos[1] - p.pos[1]) ** 2 +
            (q.pos[2] - p.pos[2]) ** 2
          const e = (q.now * 6.5) / (d + 420)
          for (let k = 0; k < 3; k++) c[k] += q.col[k] * e
        }
        const m = smoothstep(0, 0.05, a) * (1 - smoothstep(0.25, 1, a))
        pf.set(
          [
            ...p.pos,
            p.r * (1 + 1.1 * Math.sqrt(a)),
            c[0] * m,
            c[1] * m,
            c[2] * m,
            p.seed,
          ],
          i * 8
        )
      })
      if (puffs.length)
        device.queue.writeBuffer(pbo, 0, pf, 0, puffs.length * 8)
    },
    compute(p) {
      if (!live) return
      p.setPipeline(sim)
      p.setBindGroup(1, simG)
      p.dispatchWorkgroups(Math.ceil(live / 64))
      p.setPipeline(show)
      p.setBindGroup(1, showG)
      p.dispatchWorkgroups(Math.ceil(live / 64))
    },
    blend(p, kind) {
      if (kind === 'main' && puffs.length) {
        p.setPipeline(smoke.main)
        p.setBindGroup(1, smokeG)
        p.draw(4, puffs.length)
      }
      if (live) {
        const isMirror = kind === 'refl'
        p.setPipeline(paint[kind])
        p.setVertexBuffer(0, streaks, isMirror ? CAP * STREAK_BYTES : 0)
        p.drawIndirect(visible, isMirror ? 16 : 0)
      }
    },
    get alive() {
      return live
    },
  }
  return api
}

const SCORES = {
  opening: () => {
    const t = 1.6
    return [
      [t, 'peony', 'gold', -5, 49, -98, 1.2],
      [t + BAR, 'peony', 'carmine', -40, 44, -108, 0.95],
      [t + BAR + 2 * E, 'peony', 'ice', 30, 47, -106, 0.95],
      [t + 2 * BAR, 'ring', 'warm', -5, 56, -112, 1.05],
      [t + 3 * BAR, 'willow', 'gold', -32, 60, -120, 1.0],
      [t + 3 * BAR + 3 * E, 'willow', 'gold', 26, 61, -120, 1.0],
    ]
  },
  fan: () => {
    const t = 2.18
    const s = []
    const X = [-62, -32, 0, 32, 62]
    const Y = [48, 63, 71, 63, 48]
    const C = ['carmine', 'gold', 'warm', 'gold', 'carmine']
    X.forEach((x, i) => s.push([t + i * E, 'peony', C[i], x, Y[i], -112, 0.95]))
    X.forEach((x, i) =>
      s.push([
        t + BAR + 2 * E + i * E,
        'crackle',
        'warm',
        -x * 0.88,
        Y[i] + 9 - 5 * (i % 2),
        -118,
        0.85,
      ])
    )
    s.push([t + 2 * BAR + 4 * E, 'wheat', 'gold', 0, 44, -104, 1.1])
    return s
  },
  crown: () => {
    const t = 2.46
    return [
      [t, 'willow', 'gold', -66, 60, -122, 1.0],
      [t, 'willow', 'gold', 66, 60, -122, 1.0],
      [t + BAR, 'willow', 'gold', -38, 79, -128, 1.0],
      [t + BAR, 'willow', 'gold', 38, 79, -128, 1.0],
      [t + 2 * BAR, 'star', 'carmine', 0, 92, -122, 0.85],
      [t + 3 * BAR, 'crackle', 'warm', -66, 66, -114, 0.85],
      [t + 3 * BAR + 3 * E, 'crackle', 'warm', 66, 66, -114, 0.85],
    ]
  },
  finale: () => {
    const s = []
    const r = rng(1899)
    const t = 2.05
    const bar = (b, e, ...q) => s.push([t + b * BAR + e * E, ...q])
    const motif = [0, 2, 3, 4]
    const cols = [
      'carmine',
      'gold',
      'ice',
      'gold',
      'warm',
      'carmine',
      'emerald',
    ]
    motif.forEach((e, i) => {
      bar(0, e, 'peony', cols[i], -51 + 34 * i, 52 + 8 * (i % 2), -110, 0.9)
      bar(2, e, 'peony', cols[i + 3], 51 - 34 * i, 55 + 9 * (i % 2), -112, 0.9)
    })
    bar(1, 0, 'ring', 'ice', 0, 72, -118, 1.15)
    bar(3, 0, 'star', 'gold', 0, 72, -112, 1.15)
    for (let b = 4; b < 8; b++) {
      const side = b % 2 ? 1 : -1
      bar(b, 0, 'willow', 'gold', side * 50, 72, -124, 1.0)
      bar(
        b,
        2,
        'peony',
        cols[b % 7],
        -side * r.range(14, 34),
        r.range(50, 62),
        -106,
        1.0
      )
      bar(
        b,
        4,
        'crackle',
        'warm',
        -side * r.range(40, 58),
        r.range(60, 74),
        -114,
        0.9
      )
    }
    bar(8, 0, 'wheat', 'gold', 0, 48, -106, 1.35)
    bar(8, 3, 'ring', 'carmine', -52, 64, -112, 1.0)
    bar(9, 0, 'ring', 'carmine', 52, 64, -112, 1.0)
    bar(10, 0, 'star', 'carmine', -36, 70, -110, 1.05)
    bar(10, 3, 'star', 'ice', 36, 70, -110, 1.05)
    for (let b = 11; b < 15; b++)
      motif.forEach((e, i) =>
        bar(
          b,
          e,
          ['peony', 'crackle', 'peony', 'ring'][i],
          cols[(b * 3 + i) % 7],
          (i % 2 ? 1 : -1) * r.range(8, 62),
          r.range(48, 80),
          r.range(-122, -100),
          r.range(0.85, 1.1)
        )
      )
    for (let i = 0; i < 5; i++) {
      bar(
        15,
        i * 0.5,
        'willow',
        'gold',
        -64 + 32 * i,
        68 + 14 * Math.sin(i * 0.785),
        -124,
        1.15
      )
      bar(
        16,
        i * 0.75,
        'peony',
        ['carmine', 'gold', 'warm', 'gold', 'carmine'][i],
        -56 + 28 * i,
        52 + 7 * (i % 2),
        -106,
        1.05
      )
    }
    bar(16, 5, 'crackle', 'warm', -36, 76, -112, 1.15)
    bar(17, 0, 'crackle', 'warm', 36, 76, -112, 1.15)
    bar(17, 0, 'peony', 'gold', 0, 72, -108, 1.6)
    return s
  },
}
