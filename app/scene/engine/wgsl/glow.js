export const NOISE_CELLS = 64

export const GLOW = `
struct Glow {
  size: vec2f,
  pill: vec2f,
  pointer: vec2f,
  scale: f32,
  time: f32,
  run: f32,
  rise: f32,
  power: f32,
  hover: f32,
  press: f32,
  burst: f32,
  strength: f32,
  calm: f32,
  veil: f32,
}

@group(0) @binding(0) var<uniform> G: Glow;
@group(0) @binding(1) var tNoise: texture_3d<f32>;
@group(0) @binding(2) var sNoise: sampler;

const PI = 3.14159265;
const GOLD = vec3f(1.0, 0.69, 0.32);
const AMBER = vec3f(1.0, 0.47, 0.15);
const CANDLE = vec3f(1.0, 0.88, 0.66);
const REACH = 106.0;

fn hash1(n: f32) -> f32 {
  return fract(sin(n * 127.1 + 11.7) * 43758.5453);
}

fn hash3(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn noise(p: vec3f) -> f32 {
  let f = fract(p);
  let at = floor(p) + f * f * (3.0 - 2.0 * f) + 0.5;
  return textureSampleLevel(tNoise, sNoise, at / ${NOISE_CELLS}.0, 0.0).r;
}

fn wisps(p: vec3f) -> f32 {
  return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 3.1) * 0.15;
}

fn along(p: vec2f) -> f32 {
  let r = G.pill.y;
  let h = G.pill.x - r;
  let bend = PI * r;
  let whole = 4.0 * h + 2.0 * bend;
  if (abs(p.x) <= h) {
    if (p.y < 0.0) {
      return (p.x + h) / whole;
    }
    return (3.0 * h + bend - p.x) / whole;
  }
  if (p.x > 0.0) {
    return (2.0 * h + (atan2(p.y, p.x - h) + PI * 0.5) * r) / whole;
  }
  var turn = atan2(p.y, p.x + h);
  if (turn < 0.0) {
    turn += 2.0 * PI;
  }
  return (4.0 * h + bend + (turn - PI * 0.5) * r) / whole;
}

struct Edge {
  point: vec2f,
  normal: vec2f,
}

fn edgeAt(share: f32) -> Edge {
  let r = G.pill.y;
  let h = G.pill.x - r;
  let bend = PI * r;
  var way = fract(share) * (4.0 * h + 2.0 * bend);
  if (way < 2.0 * h) {
    return Edge(vec2f(way - h, -r), vec2f(0.0, -1.0));
  }
  way -= 2.0 * h;
  if (way < bend) {
    let turn = way / r - PI * 0.5;
    let n = vec2f(cos(turn), sin(turn));
    return Edge(vec2f(h, 0.0) + n * r, n);
  }
  way -= bend;
  if (way < 2.0 * h) {
    return Edge(vec2f(h - way, r), vec2f(0.0, 1.0));
  }
  way -= 2.0 * h;
  let turn = way / r + PI * 0.5;
  let n = vec2f(cos(turn), sin(turn));
  return Edge(vec2f(-h, 0.0) + n * r, n);
}

fn comet(share: f32, head: f32) -> f32 {
  let behind = fract(head - share);
  return exp(-behind * 9.0) + exp(-(1.0 - behind) * 70.0);
}

fn light(color: vec3f, veil: f32) -> vec4f {
  let shown = 1.0 - exp(-max(color, vec3f(0.0)));
  return vec4f(shown, max(shown.r, max(shown.g, shown.b)) * veil);
}

fn window(p: vec2f) -> f32 {
  let space = G.size * 0.5 / G.scale - abs(p);
  return smoothstep(0.0, 24.0, min(space.x, space.y));
}

@vertex
fn auraVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let corner = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
}

fn flames(p: vec2f, edge: vec2f, reach: f32, up: f32) -> f32 {
  let flow = vec3f(edge * 0.085, reach * 0.05 - G.rise * 0.8);
  let warp = noise(vec3f(p * 0.03, G.rise * 0.35)) * 1.6;
  let lick = smoothstep(0.25, 0.9, wisps(flow + vec3f(warp, warp * 0.6, 0.0)));
  let tall = (4.0 + 24.0 * lick) * (1.0 + 0.35 * up) * (1.0 + 0.35 * G.hover);
  return exp(-reach / tall) * (0.25 + 1.1 * lick);
}

fn rays(p: vec2f, reach: f32) -> f32 {
  let ray = normalize(vec2f(p.x * 0.5, p.y) + vec2f(0.0001));
  let spin = G.time * 0.09;
  let turned = vec2f(ray.x * cos(spin) - ray.y * sin(spin), ray.x * sin(spin) + ray.y * cos(spin));
  let wide = noise(vec3f(turned * 4.0, G.time * 0.3 + 4.0));
  let thin = noise(vec3f(turned * 13.0, 9.0 - G.time * 0.2));
  let beam = smoothstep(0.28, 0.95, wide * 0.55 + thin * 0.55);
  return beam * exp(-reach / (24.0 + 16.0 * wide)) * (0.6 + 0.8 * G.hover);
}

fn halo(p: vec2f, normal: vec2f, edge: vec2f, reach: f32, force: f32) -> vec3f {
  let up = clamp(-normal.y, -1.0, 1.0);
  let flame = flames(p, edge, reach, up);
  return GOLD * (exp(-reach / 14.0) * 0.4 + exp(-reach / 40.0) * 0.2) * force
    + mix(AMBER, GOLD, exp(-reach / 16.0)) * flame * 0.5 * force
    + GOLD * rays(p, reach) * 0.95;
}

fn surface(p: vec2f, d: f32, near: f32) -> vec3f {
  let period = fract(G.time / 4.4);
  let sweep = mix(-G.pill.x - 60.0, G.pill.x + 60.0, smoothstep(0.0, 0.26, period));
  let slant = p.x + p.y * 0.5 - sweep;
  let sheen = exp(-slant * slant / 150.0) * 0.6 + exp(-(slant + 24.0) * (slant + 24.0) / 14.0) * 0.35;
  return vec3f(1.0, 0.95, 0.86) * sheen * (1.0 - G.calm)
    + CANDLE * exp(d / 5.0) * (0.35 + 0.35 * G.hover)
    + vec3f(1.0, 0.94, 0.84) * near * 0.4;
}

@fragment
fn auraFragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = (at.xy - G.size * 0.5) / G.scale;
  let r = G.pill.y;
  let h = G.pill.x - r;
  let spine = vec2f(clamp(p.x, -h, h), 0.0);
  let away = p - spine;
  let far = max(length(away), 0.001);
  let d = far - r;
  if (d > REACH) {
    return vec4f(0.0);
  }
  let normal = away / far;
  let outside = smoothstep(-0.7, 0.7, d);
  let inside = 1.0 - outside;
  let reach = max(d, 0.0);
  let share = along(p);

  let breath = 0.86 + 0.14 * sin(G.time * 1.9) * (1.0 - G.calm);
  let near = exp(-dot(p - G.pointer, p - G.pointer) / 1500.0) * G.hover;
  let force = breath * (1.0 + 0.55 * G.hover + 0.5 * G.press);

  var color = vec3f(0.0);
  if (outside > 0.0) {
    color += halo(p, normal, spine + normal * r, reach, force) * outside;
  }
  if (inside > 0.0) {
    color += surface(p, d, near) * inside;
  }

  let chase = mix(comet(share, G.run) + 0.8 * comet(share, G.run + 0.5), 0.45, G.calm);
  let line = exp(-abs(d) * 1.25);
  let bloom = 1.0 / (1.0 + d * d * 0.02) * exp(-abs(d) / 20.0);
  let spot = near * 1.5;
  color += CANDLE * line * (0.22 + 4.2 * chase + spot) * (0.85 + 0.4 * G.hover);
  color += GOLD * bloom * (1.7 * chase + spot * 0.5) * mix(0.22, 1.0, outside);

  let ring = G.burst * (330.0 - 190.0 * G.burst);
  let lag = d - ring;
  let deep = lag / select(6.0 + G.burst * 26.0, 1.6, lag > 0.0);
  let wave = exp(-deep * deep - G.burst * 4.2);
  let flash = exp(-G.burst * 7.0) * exp(-reach / 42.0);
  color += (CANDLE * wave * 1.1 + GOLD * flash * 2.2) * G.strength;

  color *= G.power * smoothstep(0.0, 1.0, 1.0 - reach / REACH) * window(p);
  let grain = (hash3(vec3f(at.xy, fract(G.time) * 61.0)) - 0.5) / 255.0;
  let shown = light(color, mix(G.veil, 1.0, inside));
  return clamp(shown + grain * smoothstep(0.0, 0.02, shown.a), vec4f(0.0), vec4f(1.0));
}

struct Spark {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec3f,
  @location(2) star: f32,
}

const FLOATING = 70u;

@vertex
fn sparkVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Spark {
  let id = f32(i);
  let corner = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  var p = vec2f(0.0);
  var glow = 0.0;
  var size = 0.0;
  var heat = 0.0;

  if (i < FLOATING) {
    let life = 1.5 + 2.1 * hash1(id + 0.3);
    let cycle = G.rise / life + hash1(id + 5.1);
    let seed = id * 3.7 + floor(cycle) * 17.3;
    let age = fract(cycle);
    let start = edgeAt(hash1(seed));
    let push = 8.0 + 26.0 * hash1(seed + 1.0);
    let lift = 18.0 + 62.0 * hash1(seed + 2.0);
    let sway = sin(age * 7.0 + hash1(seed + 3.0) * 6.3) * 7.0 * age;
    p = start.point + start.normal * push * (1.0 - pow(1.0 - age, 2.0));
    p += vec2f(sway, -lift * pow(age, 1.4));
    let blink = 0.65 + 0.35 * sin(G.time * (9.0 + 9.0 * hash1(seed + 4.0)) + id);
    let shown = step(hash1(seed + 6.0), 0.55 + 0.45 * G.hover);
    glow = smoothstep(0.0, 0.12, age) * pow(1.0 - age, 1.5) * blink * shown * 1.7;
    size = 0.8 + 1.3 * pow(hash1(seed + 5.0), 3.0);
    heat = 1.0 - age;
  } else {
    let start = edgeAt(hash1(id));
    let speed = 30.0 + 95.0 * hash1(id + 1.0);
    let age = G.burst / (0.6 + 0.7 * hash1(id + 2.0));
    let way = 1.0 - exp(-G.burst * 4.5);
    let side = vec2f(-start.normal.y, start.normal.x) * (hash1(id + 3.0) - 0.5) * 50.0;
    p = start.point + (start.normal * speed + side) * way + vec2f(0.0, 34.0 * G.burst * G.burst);
    glow = pow(clamp(1.0 - age, 0.0, 1.0), 1.3) * 2.6 * G.strength;
    size = 0.9 + 1.5 * pow(hash1(id + 4.0), 2.0);
    heat = 1.0 - age * 0.7;
  }

  let h = G.pill.x - G.pill.y;
  let clear = length(vec2f(max(abs(p.x) - h, 0.0), p.y)) - G.pill.y;
  glow *= smoothstep(-1.0, 5.0, clear);

  let star = step(0.72, hash1(id + 9.0));
  let spread = size * mix(4.5, 9.0, star);
  let place = (p + corner * spread) * G.scale / (G.size * 0.5);
  let hidden = select(1.0, 0.0, glow < 0.004 || G.calm > 0.5);

  var out: Spark;
  out.at = vec4f(place.x * hidden, -place.y * hidden, 0.0, 1.0);
  out.uv = corner * hidden;
  out.color = mix(AMBER, CANDLE, clamp(heat, 0.0, 1.0)) * glow * G.power * window(p);
  out.star = star;
  return out;
}

@fragment
fn sparkFragment(in: Spark) -> @location(0) vec4f {
  let q = abs(in.uv);
  let far = dot(q, q);
  let round = exp(-far * 14.0) * 1.8 + exp(-far * 4.0) * 0.35;
  let cross = exp(-q.x * 26.0) * exp(-q.y * 4.5) + exp(-q.y * 26.0) * exp(-q.x * 4.5);
  let shape = mix(round, exp(-far * 60.0) * 2.0 + cross * 1.1, in.star);
  return light(in.color * shape * smoothstep(1.0, 0.7, max(q.x, q.y)), G.veil);
}
`
