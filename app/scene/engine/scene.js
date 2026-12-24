import { MATERIALS, onlyMaterial } from './wgsl/materials.js'
import { MAT } from './geo.js'
import { GROUND_VERTEX_BYTES, buildGround } from './ground.js'
import { MAP, MOON_DIR, TREE, terrainH, lakeD, pathD } from './world.js'
import { ortho, lookAt, mulM, v3, noise2 } from './math.js'
import { findSeen } from './seen.js'
import { LOOSE_TRIANGLES, isOutside, listShown, chooseLeads } from './shown.js'
import { newState } from './frame.js'
import {
  MOOD_BYTES,
  PLACED,
  PLACE_BYTES,
  PLACE_FLOATS,
  VERTEX_BYTES,
} from './wgsl/placed.js'

const TRACK_REACH = 4
const PLANT_REACH = 9
const GREAT_TREE = 1 << 16
const CLIP = 'if (i.wp.y < F.clipY) { discard; }'

const half = (() => {
  const f = new Float32Array(1)
  const i = new Uint32Array(f.buffer)
  return v => {
    f[0] = v
    const x = i[0]
    const s = (x >>> 16) & 0x8000
    const e = ((x >>> 23) & 255) - 112
    const m = x & 0x7fffff
    if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> (14 - e))
    return e >= 31 ? s | 0x7bff : s | (e << 10) | (m >> 13)
  }
})()

const BIG = [
  MAT.SNOW,
  MAT.LOG,
  MAT.PLANK,
  MAT.SHINGLE,
  MAT.STRAW,
  MAT.WHITEWASH,
  MAT.BARK,
]

export function bakeTerrainMaps(ctx) {
  const N = 512
  const d = new Uint16Array(N * N * 4)
  const H = new Float32Array((N + 2) * (N + 2))
  const st = MAP.size / N
  const X = i => MAP.minX + (i + 0.5) * st
  const Z = j => MAP.minZ + (j + 0.5) * st
  const paths = new Float32Array(N * N)
  for (let j = -1; j <= N; j++)
    for (let i = -1; i <= N; i++)
      H[(j + 1) * (N + 2) + i + 1] = terrainH(X(i), Z(j))
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const at = (a, b) => H[(b + 1) * (N + 2) + a + 1]
      const x = X(i)
      const z = Z(j)
      const nx = (at(i - 1, j) - at(i + 1, j)) / (2 * st)
      const nz = (at(i, j - 1) - at(i, j + 1)) / (2 * st)
      const l = Math.hypot(nx, 1, nz)
      const o = (j * N + i) * 4
      const pd = pathD(x, z)
      paths[j * N + i] = Math.max(0, Math.min(1, 1.25 - pd / 1.15))
      d[o] = half(at(i, j))
      d[o + 1] = half(nx / l)
      d[o + 2] = half(nz / l)
      d[o + 3] = half(Math.max(-20, Math.min(60, lakeD(x, z))))
    }
  const t = ctx.texture(
    N,
    N,
    'rgba16float',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
  )
  ctx.device.queue.writeTexture({ texture: t }, d, { bytesPerRow: N * 8 }, [
    N,
    N,
  ])
  const pt = ctx.texture(
    N,
    N,
    'r8unorm',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
  )
  ctx.device.queue.writeTexture(
    { texture: pt },
    new Uint8Array(paths.map(v => v * 255)),
    { bytesPerRow: N },
    [N, N]
  )
  const M = 256
  const levels = 9
  const nt = ctx.texture(
    M,
    M,
    'rgba8unorm',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    { mipLevelCount: levels }
  )
  let lv = new Float32Array(M * M * 4)
  const per = (x, y, p, s) => {
    const X0 = Math.floor(x)
    const Y0 = Math.floor(y)
    let f = x - X0
    let g = y - Y0
    f = f * f * (3 - 2 * f)
    g = g * g * (3 - 2 * g)
    const h = (a, b) =>
      noise2((((a % p) + p) % p) + s, (((b % p) + p) % p) + s * 1.7)
    return (
      (h(X0, Y0) * (1 - f) + h(X0 + 1, Y0) * f) * (1 - g) +
      (h(X0, Y0 + 1) * (1 - f) + h(X0 + 1, Y0 + 1) * f) * g
    )
  }
  const W = 12
  const pts = Array.from({ length: W * W }, (_, k) => [
    noise2(k * 1.0, 501),
    noise2(k * 1.0, 907),
  ])
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const u = i / M
      const v = j / M
      const o = (j * M + i) * 4
      let fb = 0
      let a = 0.5
      for (let k = 0, p = 4; k < 6; k++, p *= 2, a *= 0.5)
        fb += a * per(u * p, v * p, p, 31 + k * 97)
      let w = 9
      const cx = Math.floor(u * W)
      const cy = Math.floor(v * W)
      for (let y = -1; y < 2; y++)
        for (let x = -1; x < 2; x++) {
          const q = pts[((cy + y + W) % W) * W + ((cx + x + W) % W)]
          w = Math.min(
            w,
            Math.hypot(cx + x + q[0] - u * W, cy + y + q[1] - v * W)
          )
        }
      lv[o] =
        per(u * 32, v * 32, 32, 211) * 0.6 + per(u * 64, v * 64, 64, 411) * 0.4
      lv[o + 1] = (fb - 0.18) / 0.62
      lv[o + 2] = Math.min(1, w)
      lv[o + 3] = noise2(i, j + 7000)
    }
  for (let k = 0, S = M; k < levels; k++, S >>= 1) {
    ctx.device.queue.writeTexture(
      { texture: nt, mipLevel: k },
      new Uint8Array(lv.map(v => Math.max(0, Math.min(255, v * 255)))),
      { bytesPerRow: S * 4 },
      [S, S]
    )
    const n = S >> 1
    const q = new Float32Array(Math.max(1, n * n * 4))
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 4; c++) {
          const g = (a, b) => lv[((j * 2 + b) * S + i * 2 + a) * 4 + c]
          q[(j * n + i) * 4 + c] = (g(0, 0) + g(1, 0) + g(0, 1) + g(1, 1)) / 4
        }
    lv = q
  }
  return { terrain: t, paths: pt, noise: nt }
}

export function blankMaps(ctx) {
  const t = (f, data, usage = 0) => {
    const x = ctx.texture(
      1,
      1,
      f,
      GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | usage
    )
    if (data)
      ctx.device.queue.writeTexture(
        { texture: x },
        data,
        { bytesPerRow: 8 },
        [1, 1]
      )
    return x
  }
  const depth = ctx.texture(
    1,
    1,
    'depth32float',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
  )
  const e = ctx.device.createCommandEncoder()
  e.beginRenderPass({
    colorAttachments: [],
    depthStencilAttachment: {
      view: depth.createView(),
      depthClearValue: 1,
      depthLoadOp: 'clear',
      depthStoreOp: 'store',
    },
  }).end()
  ctx.device.queue.submit([e.finish()])
  const calm = ctx.texture(
    1,
    1,
    'rg32float',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
  )
  ctx.device.queue.writeTexture(
    { texture: calm },
    new Float32Array([-1, 2]),
    { bytesPerRow: 8 },
    [1, 1]
  )
  return {
    calm,
    occ: t('rgba16float', new Uint16Array([half(-50), half(-50), half(1), 0])),
    deform: t('rgba16float', new Uint16Array(4)),
    bird: t('rgba16float', new Uint16Array([half(-90), half(0.1), 0, 0])),
    moon: depth,
  }
}

const MESH_WGSL = `${PLACED}
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) wn: vec3f,
  @location(2) lp: vec3f,
  @location(3) ln: vec3f,
  @location(4) a: vec3f,
  @location(5) lamp: f32,
  @location(6) seed: f32,
  @location(7) id: f32
};

@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> VOut {
  let v = placed(i, k);
  var o: VOut;
  o.pos = F.viewProj * vec4f(v.wp, 1.0);
  o.wp = v.wp;
  o.wn = v.wn;
  o.lp = v.lp;
  o.ln = v.ln;
  o.a = v.look.yzw;
  o.lamp = v.lamp;
  o.seed = v.seed;
  o.id = v.look.x * 255.0;
  return o;
}

@vertex fn vsMoon(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f {
  return F.moonProj * vec4f(placed(i, k).wp, 1.0);
}

struct TOut {
  @builtin(position) pos: vec4f,
  @location(0) y: f32
};

@vertex fn vsTop(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> TOut {
  let w = placed(i, k).wp;
  var o: TOut;
  let uv = mapUV(w.xz);
  o.y = w.y;
  o.pos = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5 - w.y * 0.004, 1.0);
  return o;
}

@fragment fn fsTop(i: TOut) -> @location(0) vec4f {
  return vec4f(i.y, 0.0, 1.0, 0.0);
}

@fragment fn fs(i: VOut) -> @location(0) vec4f {
  ${CLIP}
  let id = u32(i.id + 0.5);
  let V0 = F.camPos - i.wp;
  let V = normalize(V0);
  var n = normalize(i.wn);
  if (id == 6u && dot(n, V) < 0.0) {
    n = normalize(n - 1.4 * dot(n, V) * V);
  }
  let s = material(id, i.lp, i.ln, i.wp, n, i.a, i.lamp, i.seed);
  var c = shade(s, i.wp, n, V, lampMask(i.wp));
  let d = length(V0);
  let h = hazeAmount(d, i.wp.y);
  c = mix(c, hazeColor(-V), h);
  return vec4f(c, 1.0);
}`

const FOLIAGE_WGSL = `
struct Leaf {
  @builtin(position) pos: vec4f,
  @location(0) wn: vec3f,
  @location(1) k: vec4f,
  @location(2) bits: f32
};

@vertex fn vsLeaf(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> Leaf {
  let v = placed(i, k);
  var o: Leaf;
  o.pos = F.viewProj * vec4f(v.wp, 1.0);
  o.wn = v.wn;
  o.k = vec4f(v.lp.xz * 0.45 + v.lp.y * 0.37 + v.seed, v.look.yz);
  o.bits = f32(v.lamps | (u32(v.look.x * 255.0 + 0.5) << 12u)) + v.seed * 0.96 + 0.02;
  return o;
}

fn pointAt(pos: vec4f) -> vec3f {
  let q = F.invViewProj * vec4f(pos.x / F.res.x * 2.0 - 1.0, 1.0 - pos.y / F.res.y * 2.0, 1.0, 1.0);
  return F.camPos + (q.xyz / q.w - F.camPos) / (F.near * pos.w);
}

@fragment fn fsLeaf(i: Leaf) -> @location(0) vec4f {
  let bits = u32(i.bits);
  let seed = (fract(i.bits) - 0.02) / 0.96;
  let id = (bits >> 12u) & 15u;
  let ao = i.k.z;
  let snow = i.k.w;
  let P = pointAt(i.pos);
  let V0 = F.camPos - P;
  let dist = length(V0);
  let V = V0 / dist;
  var n = normalize(i.wn);
  if (id == 6u && dot(n, V) < 0.0) {
    n = normalize(n - 1.4 * dot(n, V) * V);
  }
  let nz = textureSample(tNoise, sWrap, i.k.xy).r - 0.5;
  let cover = select(smoothstep(0.35, 0.75, snow + nz * 0.5 * step(0.02, snow))
    * smoothstep(-0.1, 0.35, n.y + 0.25 * snow), 1.0, id == 0u);
  var alb = mix(vec3f(0.012, 0.030, 0.026), vec3f(0.036, 0.078, 0.050), sat(0.4 + nz + seed * 0.4))
    * (0.6 + 0.4 * ao);
  if (id == 7u) {
    alb = vec3f(0.10, 0.075, 0.055) * (1.0 + nz);
  }
  alb = mix(alb, vec3f(0.80, 0.86, 0.94) * (1.0 + nz * 0.12), cover);
  let wrap = mix(0.11, 0.32, cover);
  let iw = 1.0 / (1.0 + wrap);
  let uv = mapUV(P.xz);
  let occ = textureSampleLevel(tOcc, sClamp, uv, 0.0);
  let open = mix(1.0, mix(occ.b, 1.0, sat((P.y - occ.g) * 0.12)), inMap(uv)) * ao;
  var e = mix(F.ambGround * (0.6 + 0.4 * open), F.ambSky * open, n.y * 0.5 + 0.5);
  let sp = F.moonProj * vec4f(P + n * 0.12, 1.0);
  let q = sp.xy * vec2f(0.5, -0.5) + 0.5;
  var m = 1.0;
  if (all(q > vec2f(0.002)) && all(q < vec2f(0.998))) {
    let t = 0.9 / vec2f(textureDimensions(tMoon));
    let z = sp.z - 0.0012;
    m = 0.25 * (textureSampleCompareLevel(tMoon, sCmp, q + t * vec2f(1.0, 0.4), z)
      + textureSampleCompareLevel(tMoon, sCmp, q + t * vec2f(-0.4, 1.0), z)
      + textureSampleCompareLevel(tMoon, sCmp, q + t * vec2f(-1.0, -0.4), z)
      + textureSampleCompareLevel(tMoon, sCmp, q + t * vec2f(0.4, -1.0), z));
  }
  let back = sat(-dot(V, F.moonDir));
  let rim = 1.0 - abs(dot(n, V));
  e += F.moonCol * m * (sat((dot(n, F.moonDir) + wrap) * iw)
    + 0.9 * back * back * rim * rim * rim * (0.4 + 0.6 * ao));
  var c = alb * e + F.moonCol * m * back * back * back * rim * rim * rim * 0.05 * (1.0 - cover);
  var w = vec3f(0.0);
  let b = F.birdPos - P;
  let b2 = dot(b, b);
  let bw = sat(1.0 - b2 / (F.birdRadius * F.birdRadius));
  w += F.birdCol * F.birdLevel * 30.0 * bw * bw / (b2 + 3.0)
    * sat((dot(n, b) / sqrt(b2) + wrap) * iw) * (0.35 + 0.65 * ao)
    * birdShadow(P + n * 0.5 + b / sqrt(b2) * 0.5);
  var mask = bits & 4095u;
  while (mask != 0u) {
    let Q = lampAt(firstTrailingBit(mask));
    mask &= mask - 1u;
    let d = Q.pos - P;
    let d2 = dot(d, d);
    let k = sat(1.0 - d2 / (Q.radius * Q.radius));
    w += Q.color * Q.level * k * k * 11.0 / (d2 + 4.0)
      * sat((dot(n, d) / sqrt(d2 + 0.01) + wrap) * iw) * mix(ao, 1.0, 0.35);
  }
  if (flashLevel() > 0.004) {
    for (var k = 0u; k < 4u; k++) {
      let Q = flashAt(k);
      let d = Q.pos - P;
      let d2 = dot(d, d);
      w += Q.color * Q.level * (0.35 + 0.65 * open) * 900.0 / (d2 + 900.0)
        * sat((dot(n, d) / sqrt(d2) + wrap) * iw);
    }
  }
  if ((bits & ${GREAT_TREE}u) != 0u) {
    let h = sat((P.y - ${TREE.y}) / 15.0) * 0.85;
    w += vec3f(1.0, 0.50, 0.18) * smoothstep(h, h + 0.15, lampAt(8u).level)
      * (0.05 + 0.22 * ao * ao);
  }
  c += alb * w;
  return vec4f(mix(c, hazeColor(-V), hazeAmount(dist, P.y)), 1.0);
}`

const TERRAIN_WGSL = `
@group(1) @binding(0) var tPath: texture_2d<f32>;

struct TV {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) wn: vec3f
};

fn deformAt(xz: vec2f) -> vec4f {
  let uv = mapUV(xz);
  return textureSampleLevel(tDeform, sClamp, uv, 0.0) * inMap(uv);
}

@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f) -> TV {
  var o: TV;
  o.wp = p;
  o.wp.y -= deformAt(p.xz).r * step(0.05, p.y);
  o.wn = n.xyz;
  o.pos = F.viewProj * vec4f(o.wp, 1.0);
  return o;
}

@vertex fn vsTop(@location(0) p: vec3f) -> TOut {
  var o: TOut;
  let uv = mapUV(p.xz);
  o.y = max(p.y, 0.0);
  o.pos = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5 - p.y * 0.004, 1.0);
  return o;
}

@vertex fn vsMoon(@location(0) p: vec3f) -> @builtin(position) vec4f {
  return F.moonProj * vec4f(p - vec3f(0.0, 0.1, 0.0), 1.0);
}

@fragment fn fs(i: TV) -> @location(0) vec4f {
  ${CLIP}
  let V0 = F.camPos - i.wp;
  let V = normalize(V0);
  let d = length(V0);
  let uv = mapUV(i.wp.xz);
  let k = inMap(uv);
  var gn = normalize(i.wn);
  if (k > 0.0) {
    let tm = textureSampleLevel(tTerrain, sClamp, uv, 0.0);
    let nn = vec3f(tm.g, sqrt(max(0.0, 1.0 - tm.g * tm.g - tm.b * tm.b)), tm.b);
    gn = normalize(mix(gn, nn, k));
  }
  var s = snowSurf(i.wp, gn, 1.0);
  if (d < 150.0) {
    let rip = textureSample(tNoise, sWrap, i.wp.xz * vec2f(0.055, 0.16)).g * 0.16
      * smoothstep(150.0, 30.0, d);
    s.n = bump(s.n, i.wp, rip, 1.0);
  }
  if (k > 0.0) {
    let path = textureSample(tPath, sClamp, uv).r * k;
    if (path > 0.01) {
      let f = textureSample(tNoise, sWrap, i.wp.xz * 0.62).b;
      let f2 = textureSample(tNoise, sWrap, i.wp.zx * 0.29 + 0.4).r;
      let e = smoothstep(0.15, 0.75, path + (f2 - 0.5) * 0.4);
      s.n = bump(s.n, i.wp, (f * 0.20 + f2 * 0.1 - 0.2) * e, 1.0);
      s.alb *= mix(vec3f(1.0), vec3f(0.66, 0.70, 0.78), e * (0.55 + 0.45 * (1.0 - f)));
      s.ao *= 1.0 - 0.35 * e * (1.0 - f);
    }
    let df = deformAt(i.wp.xz);
    if (df.r != 0.0 || df.g != 0.0) {
      let tx = 1.0 / vec2f(textureDimensions(tDeform));
      let e1 = MAP_SIZE * tx.x;
      let hx = textureSampleLevel(tDeform, sClamp, uv + vec2f(tx.x, 0.0), 0.0).r
        - textureSampleLevel(tDeform, sClamp, uv - vec2f(tx.x, 0.0), 0.0).r;
      let hz = textureSampleLevel(tDeform, sClamp, uv + vec2f(0.0, tx.y), 0.0).r
        - textureSampleLevel(tDeform, sClamp, uv - vec2f(0.0, tx.y), 0.0).r;
      s.n = normalize(s.n + vec3f(hx, 0.0, hz) * k / (2.0 * e1) * 1.3);
      s.ao *= 1.0 - 0.55 * smoothstep(0.02, 0.3, df.r);
      s.emi += F.birdCol * (df.g * df.g * 2.6 + pow(df.g, 6.0) * 5.0);
    }
  }
  if (i.wp.y > 12.0 && gn.y < 0.8) {
    let rock = smoothstep(0.62, 0.48,
      gn.y + (textureSample(tNoise, sWrap, i.wp.xz * 0.021).g - 0.5) * 0.35)
      * smoothstep(12.0, 40.0, i.wp.y);
    s.alb = mix(s.alb, vec3f(0.075, 0.085, 0.105), rock);
    s.snow = 1.0 - rock;
    s.sss *= 1.0 - rock;
  }
  var c = shade(s, i.wp, gn, V, lampMask(i.wp));
  let h = hazeAmount(d, i.wp.y);
  c = mix(c, hazeColor(-V), h);
  return vec4f(c, 1.0);
}`

const SKYVIS_WGSL = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var pth: texture_2d<f32>;

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let N = vec2f(textureDimensions(dst));
  let uv = (vec2f(g.xy) + 0.5) / N;
  let h0 = textureSampleLevel(src, smp, uv, 0.0).r;
  let px = 1.0 / 160.0;
  var b = 0.0;
  var w = 0.0;
  for (var y = -5; y <= 5; y++) {
    for (var x = -5; x <= 5; x++) {
      let q = vec2f(f32(x), f32(y));
      let k = exp(-dot(q, q) * 0.10);
      b += textureSampleLevel(src, smp, uv + q * 0.55 * px, 0.0).r * k;
      w += k;
    }
  }
  var g0 = h0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.785;
    g0 = min(g0, textureSampleLevel(src, smp, uv + vec2f(cos(a), sin(a)) * 0.5 * px, 0.0).r);
  }
  var v = 0.0;
  for (var i = 0; i < 12; i++) {
    let a = (f32(i) + 0.5) * 0.5236;
    let d = vec2f(cos(a), sin(a));
    var m = 0.0;
    for (var j = 0; j < 9; j++) {
      let r = 0.35 + 0.42 * f32(j * j) * 0.32 + f32(j) * 0.25;
      m = max(m, (textureSampleLevel(src, smp, uv + d * r * px, 0.0).r - h0) / r);
    }
    v += 1.0 - m / sqrt(1.0 + m * m);
  }
  textureStore(dst, g.xy, vec4f(h0, b / w, clamp(v / 12.0, 0.0, 1.0),
    textureSampleLevel(pth, smp, uv, 0.0).r));
}`

const CALM_WGSL = K => `
@group(0) @binding(0) var src: texture_depth_2d;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let top = vec2i(textureDimensions(src)) - 1;
  let o = vec2i(p.xy) * ${K} - 3;
  var lo = 9.0;
  var hi = -9.0;
  for (var y = 0; y < ${K + 6}; y++) {
    for (var x = 0; x < ${K + 6}; x++) {
      let d = textureLoad(src, clamp(o + vec2i(x, y), vec2i(0), top), 0);
      lo = min(lo, d);
      hi = max(hi, d);
    }
  }
  return vec4f(lo, hi, 0.0, 1.0);
}`

const isAlive = it =>
  it.living.some(t => t.sway > 0) || (it.foliage && it.n / 3 > LOOSE_TRIANGLES)

export async function createScene(ctx, maps) {
  const { device } = ctx
  const land = buildGround()
  const { STORAGE, VERTEX, INDEX } = GPUBufferUsage
  const tv = ctx.buffer(land.vertices, VERTEX)
  const ti = ctx.buffer(land.whole, INDEX)
  const TL = [
    {
      arrayStride: GROUND_VERTEX_BYTES,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
      ],
    },
  ]
  const pBGL = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }],
  })
  const pBG = device.createBindGroup({
    layout: pBGL,
    entries: [{ binding: 0, resource: maps.paths.createView() }],
  })
  const placedBGL = device.createBindGroupLayout({
    entries: [0, 1, 2].map(binding => ({
      binding,
      visibility: GPUShaderStage.VERTEX,
      buffer: { type: 'read-only-storage' },
    })),
  })
  const mm = ctx.shader(MATERIALS + MESH_WGSL, 'mesh')
  const tm = ctx.shader(
    MATERIALS +
      TERRAIN_WGSL +
      'struct TOut { @builtin(position) pos: vec4f, @location(0) y: f32 };',
    'terrain'
  )
  const L0 = device.createPipelineLayout({
    bindGroupLayouts: [ctx.frameBGL, placedBGL],
  })
  const L1 = device.createPipelineLayout({
    bindGroupLayouts: [ctx.frameBGL, pBGL],
  })
  const split = (code, o) =>
    Promise.all([
      ctx.pipelines({
        ...o,
        module: ctx.shader(code.replaceAll(CLIP, ''), o.label),
        refl: false,
      }),
      ctx.pipelines({
        ...o,
        module: ctx.shader(code, o.label + ' mirrored'),
        main: false,
        cullMode: 'none',
      }),
    ]).then(([a, b]) => ({ main: a.main, refl: b.refl }))
  const depthOnly = (layout, module, buffers, entryPoint) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module, entryPoint, buffers },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 1,
        depthBiasSlopeScale: 2,
      },
    })
  const top = (module, buffers, layout) =>
    device.createRenderPipelineAsync({
      layout,
      vertex: { module, entryPoint: 'vsTop', buffers },
      fragment: {
        module: mm,
        entryPoint: 'fsTop',
        targets: [{ format: 'rgba16float' }],
      },
      primitive: { topology: 'triangle-list' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
      },
    })
  const fast = code =>
    Promise.all(
      BIG.map(id =>
        ctx
          .pipelines({
            label: `material ${id}`,
            module: ctx.shader(
              onlyMaterial(id) +
                code
                  .replaceAll(CLIP, '')
                  .replace('id == 6u', 'false')
                  .replace('material(id,', `material(${id}u,`),
              `material ${id}`
            ),
            layouts: [placedBGL],
            refl: false,
          })
          .then(p => p.main)
      )
    )
  const K = ctx.light ? 4 : 8
  const calmModule = device.createShaderModule({ code: CALM_WGSL(K) })
  const [mesh, leaf, ter, mMoon, tMoon, mTop, tTop, calmest, openness] =
    await Promise.all([
      split(MATERIALS + MESH_WGSL, {
        label: 'mesh',
        layouts: [placedBGL],
        cullMode: 'none',
      }),
      ctx.pipelines({
        label: 'foliage',
        module: ctx.shader(
          MESH_WGSL.slice(0, MESH_WGSL.indexOf('@fragment fn fs(i: VOut)')) +
            FOLIAGE_WGSL,
          'foliage'
        ),
        vs: 'vsLeaf',
        fs: 'fsLeaf',
        layouts: [placedBGL],
        cullMode: 'none',
      }),
      split(
        MATERIALS +
          TERRAIN_WGSL +
          'struct TOut { @builtin(position) pos: vec4f, @location(0) y: f32 };',
        { label: 'terrain', buffers: TL, layouts: [pBGL], cullMode: 'back' }
      ),
      depthOnly(L0, mm, [], 'vsMoon'),
      depthOnly(L1, tm, TL, 'vsMoon'),
      top(mm, [], L0),
      top(tm, TL, L1),
      device.createRenderPipelineAsync({
        label: 'calm',
        layout: 'auto',
        vertex: { module: calmModule },
        fragment: { module: calmModule, targets: [{ format: 'rg32float' }] },
      }),
      device.createComputePipelineAsync({
        label: 'openness',
        layout: 'auto',
        compute: {
          module: device.createShaderModule({ code: SKYVIS_WGSL }),
          entryPoint: 'main',
        },
      }),
    ])
  let big = []
  const items = []
  const total = { vertices: 0, places: 0, indices: 0, corners: land.count }
  const alive = []
  let lean
  let lamps
  let placedBG
  let buffers = null
  let lists = null
  const moonProj = (() => {
    const c = [0, 4, -18]
    const d = MOON_DIR
    const view = lookAt(v3.mad(c, d, 160), c, [0, 1, 0])
    return mulM(ortho(-72, 72, -46, 46, 10, 320), view)
  })()
  const load = () => {
    const vertices = new Uint8Array(total.vertices * VERTEX_BYTES)
    const places = new Uint8Array(total.places * PLACE_BYTES)
    const indices = new Uint32Array(total.indices)
    let place = 0
    for (const it of [...items].sort((a, b) => isAlive(b) - isAlive(a))) {
      it.place = place
      place += it.placed
      if (isAlive(it)) alive.push(...it.living)
      vertices.set(new Uint8Array(it.mesh.vertices), it.vertex * VERTEX_BYTES)
      places.set(new Uint8Array(it.data.buffer), it.place * PLACE_BYTES)
      indices.set(it.indices, it.from)
    }
    lean = new Float32Array((alive.length * MOOD_BYTES) / 4)
    lamps = new Uint32Array(lean.buffer)
    buffers = {
      vertices: ctx.buffer(vertices, STORAGE),
      places: ctx.buffer(places, STORAGE),
      moods: ctx.buffer(new Uint8Array(total.places * MOOD_BYTES), STORAGE),
      indices: ctx.buffer(indices, INDEX),
    }
    placedBG = device.createBindGroup({
      layout: placedBGL,
      entries: ['vertices', 'places', 'moods'].map((name, binding) => ({
        binding,
        resource: { buffer: buffers[name] },
      })),
    })
  }
  const stir = ({ time, wind, lights }) => {
    const lit = lights.flatMap(({ pos, radius, level }, k) =>
      level > 0.004
        ? { pos, bit: 1 << k, isLow: k < 7, reach: radius + PLANT_REACH }
        : []
    )
    alive.forEach(({ x, y, z, sway, seed, id }, i) => {
      const o = i * 4
      const phase = time * 0.9 + seed * 40
      lean[o] = wind[0] * sway * 0.0009 * (1 + 0.7 * Math.sin(phase))
      lean[o + 1] = wind[2] * sway * 0.0009 * (1 + 0.7 * Math.sin(phase * 1.13))
      lamps[o + 2] = id === 8 ? GREAT_TREE : 0
      for (const { pos, bit, isLow, reach } of lit) {
        const dy = y + 5 - pos[1]
        if (isLow && dy > 2.8 + PLANT_REACH) continue
        if ((x - pos[0]) ** 2 + dy ** 2 + (z - pos[2]) ** 2 < reach ** 2)
          lamps[o + 2] |= bit
      }
    })
    device.queue.writeBuffer(buffers.moods, 0, lean)
  }
  const track = ([x, , z]) => {
    for (const block of land.blocks) {
      const { lo, hi } = block
      block.isTracked ||=
        x > lo[0] - TRACK_REACH &&
        x < hi[0] + TRACK_REACH &&
        z > lo[2] - TRACK_REACH &&
        z < hi[2] + TRACK_REACH
    }
  }
  const drawStatic = (p, snow, things, view) => {
    p.setPipeline(snow)
    p.setBindGroup(1, pBG)
    p.setVertexBuffer(0, tv)
    p.setIndexBuffer(ti, 'uint32')
    p.drawIndexed(land.whole.length)
    p.setPipeline(things)
    p.setBindGroup(1, placedBG)
    p.setIndexBuffer(buffers.indices, 'uint32')
    for (const it of items)
      if (it.views.includes(view))
        p.drawIndexed(it.n, it.count, it.from, 0, it.place)
  }
  const drawParts = (p, parts, planes) => {
    let from = 0
    let count = 0
    for (const g of parts) {
      if (g.item?.count === 0 || (!g.item?.moves && isOutside(planes, g)))
        continue
      const run = (g.block?.isTracked && g.tracked) || g
      if (run.from === from + count) count += run.count
      else {
        if (count) p.drawIndexed(count, 1, from)
        from = run.from
        count = run.count
      }
    }
    if (count) p.drawIndexed(count, 1, from)
  }
  const pipelineOf = (kind, look) => {
    if (look === 'leaf') return leaf[kind]
    return big[BIG.indexOf(look)] ?? mesh[kind]
  }
  return {
    moonProj,
    items,
    add(
      mesh,
      instances,
      { views = 'mrst', label = '', foliage = false, moves = false } = {}
    ) {
      const count = instances.length
      const all = [0, mesh.indexCount]
      const { indices, ranges } = foliage
        ? { indices: mesh.indices, ranges: {} }
        : sortByLook(mesh)
      const it = {
        mesh,
        indices: chooseLeads(indices, !foliage),
        ranges: { ...ranges, all },
        label,
        foliage,
        moves,
        views,
        count,
        placed: count,
        n: mesh.indexCount,
        vertex: total.vertices,
        place: 0,
        living: instances.map(({ x, y, z, sway = 0, seed = 0, id = 0 }) => ({
          x,
          y,
          z,
          sway,
          seed,
          id,
        })),
        from: total.indices,
        corner: total.corners,
        corners: mesh.vertexCount,
        data: new Float32Array(count * PLACE_FLOATS),
        update() {
          if (buffers)
            device.queue.writeBuffer(
              buffers.places,
              it.place * PLACE_BYTES,
              it.data
            )
        },
        reshape() {
          if (buffers)
            device.queue.writeBuffer(
              buffers.vertices,
              it.vertex * VERTEX_BYTES,
              it.mesh.vertices
            )
        },
      }
      const whole = new Uint32Array(it.data.buffer)
      instances.forEach((t, k) => {
        const o = k * PLACE_FLOATS
        it.data.set([t.x, t.y, t.z, t.s ?? 1], o)
        const yaw = t.yaw ?? 0
        it.data.set(
          [Math.cos(yaw), Math.sin(yaw), t.id ?? 0, t.seed ?? 0],
          o + 4
        )
        whole[o + 8] = it.vertex
        whole[o + 9] = it.corner + k * it.corners
      })
      total.vertices += it.corners
      total.places += count
      total.indices += it.n
      total.corners += it.corners * count
      items.push(it)
      return it
    },
    draw(pass, kind, state, vp, box = [-1, -1, 1, 1]) {
      if (!lists) return
      if (kind === 'main') {
        stir(state)
        if (state.bird.press > 0.3) track(state.bird.pos)
        for (const it of items) if (it.moves && it.count) track(it.data)
      }
      const planes = [
        [1, 0, -box[0]],
        [-1, 0, box[2]],
        [0, 1, -box[1]],
        [0, -1, box[3]],
      ].map(([a, b, w]) =>
        [0, 1, 2, 3].map(
          c => w * vp[c * 4 + 3] + a * vp[c * 4] + b * vp[c * 4 + 1]
        )
      )
      const { ground, groups, indices } = lists[kind]
      pass.setIndexBuffer(indices, 'uint32')
      pass.setPipeline(ter[kind])
      pass.setBindGroup(1, pBG)
      pass.setVertexBuffer(0, tv)
      drawParts(pass, ground, planes)
      pass.setBindGroup(1, placedBG)
      for (const { look, parts } of groups) {
        pass.setPipeline(pipelineOf(kind, look))
        drawParts(pass, parts, planes)
      }
    },
    bakeStatic(blankGroup) {
      load()
      stir(newState())
      const moon = ctx.texture(
        ctx.light ? 2048 : 4096,
        ctx.light ? 1408 : 2816,
        'depth32float',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      )
      const T = ctx.light ? 1024 : 2048
      const raw = ctx.texture(
        T,
        T,
        'rgba16float',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      )
      const dz = ctx.texture(
        T,
        T,
        'depth32float',
        GPUTextureUsage.RENDER_ATTACHMENT
      )
      const occ = ctx.texture(
        T,
        T,
        'rgba16float',
        GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
      )
      const e = device.createCommandEncoder()
      let p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: moon.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      })
      p.setBindGroup(0, blankGroup)
      drawStatic(p, tMoon, mMoon, 's')
      p.end()
      p = e.beginRenderPass({
        colorAttachments: [
          {
            view: raw.createView(),
            clearValue: [-20, 0, 0, 0],
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
        depthStencilAttachment: {
          view: dz.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
      })
      p.setBindGroup(0, blankGroup)
      drawStatic(p, tTop, mTop, 't')
      p.end()
      const calm = ctx.texture(
        moon.width / K,
        moon.height / K,
        'rg32float',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      )
      p = e.beginRenderPass({
        colorAttachments: [
          {
            view: calm.createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [-1, 2, 0, 1],
          },
        ],
      })
      p.setPipeline(calmest)
      p.setBindGroup(
        0,
        device.createBindGroup({
          layout: calmest.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: moon.createView() }],
        })
      )
      p.draw(3)
      p.end()
      const c = e.beginComputePass()
      c.setPipeline(openness)
      c.setBindGroup(
        0,
        device.createBindGroup({
          layout: openness.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: raw.createView() },
            { binding: 1, resource: ctx.sClamp },
            { binding: 2, resource: occ.createView() },
            { binding: 3, resource: maps.paths.createView() },
          ],
        })
      )
      c.dispatchWorkgroups(T / 8, T / 8)
      c.end()
      device.queue.submit([e.finish()])
      device.queue.onSubmittedWorkDone().then(() => {
        raw.destroy()
        dz.destroy()
      })
      const smooth = ctx.buffer(land.smooth, INDEX)
      const listed = findSeen(ctx, {
        layout: placedBGL,
        placed: { group: placedBG, indices: buffers.indices, stir },
        ground: {
          layout: TL,
          vertices: tv,
          indices: smooth,
          count: land.smooth.length,
        },
        items: items.filter(it => !it.moves),
        corners: total.corners,
      })
        .catch(() => ({ main: () => true, refl: () => true }))
        .then(({ main, refl }) => {
          const list = (view, looks, isSeen) => {
            const here = items.filter(it => it.views.includes(view))
            const { indices, ...rest } = listShown(land, here, looks, isSeen)
            return { ...rest, indices: ctx.buffer(indices, INDEX) }
          }
          lists = {
            main: list('m', [...BIG, 'rest'], main),
            refl: list('r', ['all'], refl),
          }
          buffers.indices.destroy()
          smooth.destroy()
          ti.destroy()
          for (const it of items) {
            it.indices = null
            if (!it.moves) it.mesh = null
          }
        })
      const ready = Promise.all([listed, fast(MESH_WGSL)]).then(([, made]) => {
        big = made
      })
      return { moon, occ, calm, ready }
    },
  }
}

function sortByLook({ vertices, indices }) {
  const looks = new Uint8Array(vertices)
  const lookOf = q => looks[indices[q] * VERTEX_BYTES + 16]
  const ranges = {}
  const sorted = new Uint32Array(indices.length)
  let at = 0
  for (const look of [...BIG, 'rest']) {
    const from = at
    for (let q = 0; q < indices.length; q += 3) {
      const id = lookOf(q)
      if (look === 'rest' ? BIG.includes(id) : id !== look) continue
      sorted[at++] = indices[q]
      sorted[at++] = indices[q + 1]
      sorted[at++] = indices[q + 2]
    }
    ranges[look] = [from, at]
  }
  return { indices: sorted, ranges }
}
