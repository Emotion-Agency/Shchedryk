export const FRAME_BYTES = 1040

export const COMMON = `
diagnostic(off, derivative_uniformity);

struct Light {
  pos: vec3f,
  radius: f32,
  color: vec3f,
  level: f32
};

struct Frame {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  prevViewProj: mat4x4f,
  view: mat4x4f,
  moonProj: mat4x4f,
  camPos: vec3f,
  time: f32,
  camRight: vec3f,
  dt: f32,
  camUp: vec3f,
  frameIdx: f32,
  res: vec2f,
  near: f32,
  pass_: f32,
  moonDir: vec3f,
  clipY: f32,
  moonCol: vec3f,
  snowfall: f32,
  ambSky: vec3f,
  fogDensity: f32,
  ambGround: vec3f,
  stars: f32,
  birdPos: vec3f,
  birdRadius: f32,
  birdCol: vec3f,
  birdLevel: f32,
  birdVel: vec3f,
  birdPress: f32,
  wind: vec3f,
  exposure: f32,
  story: vec4f,
  lights: array<vec4f, 24>,
  flashes: array<vec4f, 8>,
};

@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var sClamp: sampler;
@group(0) @binding(2) var sWrap: sampler;
@group(0) @binding(3) var tTerrain: texture_2d<f32>;
@group(0) @binding(4) var tOcc: texture_2d<f32>;
@group(0) @binding(5) var tNoise: texture_2d<f32>;
@group(0) @binding(6) var tDeform: texture_2d<f32>;
@group(0) @binding(7) var tMoon: texture_depth_2d;
@group(0) @binding(8) var sCmp: sampler_comparison;
@group(0) @binding(10) var tCalm: texture_2d<f32>;
@group(0) @binding(9) var tBird: texture_2d<f32>;
const PI = 3.14159265;
const MAP_MIN = vec2f(-80.0, -104.0);
const MAP_SIZE = 160.0;

fn lampAt(k: u32) -> Light {
  let a = F.lights[k * 2u];
  let b = F.lights[k * 2u + 1u];
  return Light(a.xyz, a.w, b.xyz, b.w);
}

fn flashAt(k: u32) -> Light {
  let a = F.flashes[k * 2u];
  let b = F.flashes[k * 2u + 1u];
  return Light(a.xyz, a.w, b.xyz, b.w);
}

fn flashLevel() -> f32 {
  return F.flashes[1].w + F.flashes[3].w + F.flashes[5].w + F.flashes[7].w;
}

fn mapUV(xz: vec2f) -> vec2f {
  return (xz - MAP_MIN) / MAP_SIZE;
}

fn inMap(uv: vec2f) -> f32 {
  let d = min(uv, 1.0 - uv);
  return smoothstep(0.0, 0.03, min(d.x, d.y));
}

fn sat(x: f32) -> f32 {
  return clamp(x, 0.0, 1.0);
}

fn lum(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn hash11(p: f32) -> f32 {
  var q = fract(p * 0.1031);
  q *= q + 33.33;
  q *= q + q;
  return fract(q);
}

fn hash21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn hash22(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn hash33(p: vec3f) -> vec3f {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3f(1,0,0)), u.x),
    mix(hash31(i + vec3f(0,1,0)), hash31(i + vec3f(1,1,0)), u.x), u.y),
    mix(mix(hash31(i + vec3f(0,0,1)), hash31(i + vec3f(1,0,1)), u.x),
    mix(hash31(i + vec3f(0,1,1)), hash31(i + vec3f(1,1,1)), u.x), u.y), u.z);
}

fn fbm3(p: vec3f) -> f32 {
  var a = 0.5;
  var s = 0.0;
  var q = p;
  for (var i = 0; i < 4; i++) {
    s += a * vnoise3(q);
    q = q * 2.03 + 17.1;
    a *= 0.5;
  }
  return s;
}

fn ign(px: vec2f, k: f32) -> f32 {
  let p = px + 5.588238 * (k % 64.0);
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

fn viewRay(uv: vec2f) -> vec3f {
  let h = F.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  return normalize(h.xyz / h.w - F.camPos);
}

fn viewDist(depth: f32) -> f32 {
  return F.near / max(depth, 1e-7);
}

fn occY(xz: vec2f) -> f32 {
  return textureSampleLevel(tOcc, sClamp, mapUV(xz), 0.0).r;
}

fn birdShadow(p: vec3f) -> f32 {
  let uv = mapUV(p.xz);
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
    return 1.0;
  }
  let s = textureSampleLevel(tBird, sClamp, uv, 0.0).xy;
  return smoothstep(s.x - s.y, s.x + s.y, p.y);
}

fn moonShadow(p: vec3f, n: vec3f) -> f32 {
  let c = F.moonProj * vec4f(p + n * 0.12, 1.0);
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) {
    return 1.0;
  }
  let tx = 1.0 / vec2f(textureDimensions(tMoon));
  var s = 0.0;
  let e = 1.35 * tx;
  let z = c.z - 0.0012;
  let far = textureLoad(tCalm, vec2i(uv * vec2f(textureDimensions(tCalm))), 0).xy;
  if (z <= far.x) {
    return 1.0;
  }
  if (z > far.y) {
    return 0.0;
  }
  ${[-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => `s += textureSampleCompareLevel(tMoon, sCmp, uv + e * vec2f(${x}.0, ${y}.0), z);`)).join(' ')}
  return s / 9.0;
}

fn lampMask(p: vec3f) -> u32 {
  var m = 0u;
  ${Array.from({ length: 12 }, (_, k) => `{ let L = lampAt(${k}u); let d = p - L.pos; m |= select(0u, ${1 << k}u, L.level > 0.004 && dot(d, d) < L.radius * L.radius${k < 7 ? ' && d.y < 2.8' : ''}); }`).join('\n  ')}
  return m;
}

fn hazeAmount(dist: f32, y: f32) -> f32 {
  return 1.0 - exp(-F.fogDensity * dist * (0.35 + 0.65 * exp(-max(y, 0.0) * 0.045)));
}

fn hazeColor(rd: vec3f) -> vec3f {
  let m = pow(sat(dot(rd, F.moonDir) * 0.5 + 0.5), 6.0);
  return F.ambSky * (0.55 + 0.35 * sat(1.0 - rd.y * 2.5)) + F.moonCol * (0.05 + 0.22 * m);
}

fn ambientAt(p: vec3f) -> vec3f {
  var c = F.ambSky * 0.8 + F.moonCol * 0.35;
  let b = F.birdPos - p;
  let bd = dot(b, b);
  c += F.birdCol * F.birdLevel * 9.0 / (bd + 1.2) * sat(1.0 - bd / (F.birdRadius * F.birdRadius));
  for (var i = 0u; i < 10u; i++) {
    let L = lampAt(i);
    if (L.level < 0.004) {
      continue;
    }
    let d = L.pos - p;
    let r2 = dot(d, d);
    let w = sat(1.0 - r2 / (L.radius * L.radius));
    c += L.color * L.level * w * w * 5.0 / (r2 + 5.0);
  }
  for (var i = 0u; i < 4u; i++) {
    let L = flashAt(i);
    if (L.level < 0.004) {
      continue;
    }
    let d = L.pos - p;
    c += L.color * L.level * 90.0 / (dot(d, d) + 300.0);
  }
  return c;
}
`
