import { MATERIALS, onlyMaterial } from './wgsl/materials.js'
import { MAT } from './geo.js'
import { MAP, MOON_DIR, terrainH, lakeD, pathD } from './world.js'
import { ortho, lookAt, mulM, v3, noise2 } from './math.js'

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

const VERTEX_LAYOUT = {
  arrayStride: 20,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'uint8x4' },
  ],
}

const BIG = [
  MAT.SNOW,
  MAT.LOG,
  MAT.PLANK,
  MAT.SHINGLE,
  MAT.STRAW,
  MAT.WHITEWASH,
  MAT.BARK,
]

const INSTANCE_LAYOUT = {
  arrayStride: 32,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 3, offset: 0, format: 'float32x4' },
    { shaderLocation: 4, offset: 16, format: 'float32x4' },
  ],
}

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

const MESH_WGSL = `
struct VIn {
  @location(0) p: vec3f,
  @location(1) n: vec4f,
  @location(2) a: vec4u,
  @location(3) i0: vec4f,
  @location(4) i1: vec4f
};

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) wn: vec3f,
  @location(2) lp: vec3f,
  @location(3) ln: vec3f,
  @location(4) a: vec4f,
  @location(5) @interpolate(flat) inst: vec4f,
  @location(6) @interpolate(flat) id: u32,
  @location(7) @interpolate(flat) mask: u32
};

fn place(v: VIn) -> VOut {
  var o: VOut;
  let c = cos(v.i1.x);
  let s = sin(v.i1.x);
  var q = v.p * v.i0.w;
  if (v.i1.w > 0.0) {
    let k = v.i1.w * q.y * q.y * 0.0009;
    let ph = F.time * 0.9 + v.i1.z * 40.0;
    q += vec3f(F.wind.x * k * (1.0 + 0.7 * sin(ph)), 0.0,
      F.wind.z * k * (1.0 + 0.7 * sin(ph * 1.13)));
  }
  o.wp = vec3f(q.x * c + q.z * s, q.y, -q.x * s + q.z * c) + v.i0.xyz;
  let n = v.n.xyz;
  o.wn = vec3f(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  o.lp = v.p;
  o.ln = n;
  o.a = vec4f(0.0, vec3f(v.a.yzw) / 255.0);
  o.inst = v.i1;
  o.id = v.a.x;
  return o;
}

@vertex fn vs(v: VIn) -> VOut {
  var o = place(v);
  o.pos = F.viewProj * vec4f(o.wp, 1.0);
  o.mask = lampMask(o.wp, 1.5);
  return o;
}

@vertex fn vsMoon(v: VIn) -> @builtin(position) vec4f {
  return F.moonProj * vec4f(place(v).wp, 1.0);
}

struct TOut {
  @builtin(position) pos: vec4f,
  @location(0) y: f32
};

@vertex fn vsTop(v: VIn) -> TOut {
  let w = place(v).wp;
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
  let V0 = F.camPos - i.wp;
  let V = normalize(V0);
  var n = normalize(i.wn);
  if (i.id == 6u && dot(n, V) < 0.0) {
    n = normalize(n - 1.4 * dot(n, V) * V);
  }
  let s = material(i.id, i.lp, i.ln, i.wp, n, i.a.y, i.a.z, i.a.w, i.inst);
  var c = shade(s, i.wp, n, V, i.mask);
  let d = length(V0);
  let h = hazeAmount(d, i.wp.y);
  c = mix(c, hazeColor(-V), h);
  return vec4f(c, 1.0);
}`

const FOLIAGE_WGSL = `
struct Leaf {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) wn: vec3f,
  @location(2) k: vec4f,
  @location(3) y: f32,
  @location(4) @interpolate(flat) m: u32
};

@vertex fn vsLeaf(v: VIn) -> Leaf {
  let q = place(v);
  var o: Leaf;
  o.pos = F.viewProj * vec4f(q.wp, 1.0);
  o.wp = q.wp;
  o.wn = q.wn;
  o.k = vec4f(v.p.xz * 0.45 + v.p.y * 0.37 + v.i1.z, q.a.yz);
  o.y = v.p.y;
  o.m = lampMask(v.i0.xyz + vec3f(0.0, 5.0, 0.0), 9.0) | (q.id << 12u)
    | select(0u, 65536u, v.i1.y > 7.5) | (u32(clamp(v.i1.z, 0.0, 1.0) * 32767.0) << 17u);
  return o;
}

@fragment fn fsLeaf(i: Leaf) -> @location(0) vec4f {
  let id = (i.m >> 12u) & 15u;
  let seed = f32(i.m >> 17u) / 32767.0;
  let ao = i.k.z;
  let snow = i.k.w;
  let V0 = F.camPos - i.wp;
  let dist = length(V0);
  let V = V0 / dist;
  var n = normalize(i.wn);
  if (id == 6u && dot(n, V) < 0.0) {
    n = normalize(n - 1.4 * dot(n, V) * V);
  }
  let P = i.wp;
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
  var mask = i.m & 4095u;
  while (mask != 0u) {
    let Q = F.lights[firstTrailingBit(mask)];
    mask &= mask - 1u;
    let d = Q.pos - P;
    let d2 = dot(d, d);
    let k = sat(1.0 - d2 / (Q.radius * Q.radius));
    w += Q.color * Q.level * k * k * 11.0 / (d2 + 4.0)
      * sat((dot(n, d) / sqrt(d2 + 0.01) + wrap) * iw) * mix(ao, 1.0, 0.35);
  }
  if (F.flashes[0].level + F.flashes[1].level + F.flashes[2].level + F.flashes[3].level > 0.004) {
    for (var k = 0; k < 4; k++) {
      let Q = F.flashes[k];
      let d = Q.pos - P;
      let d2 = dot(d, d);
      w += Q.color * Q.level * (0.35 + 0.65 * open) * 900.0 / (d2 + 900.0)
        * sat((dot(n, d) / sqrt(d2) + wrap) * iw);
    }
  }
  if ((i.m & 65536u) != 0u) {
    let h = sat(i.y / 15.0) * 0.85;
    w += vec3f(1.0, 0.50, 0.18) * smoothstep(h, h + 0.15, F.lights[8].level)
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
  @location(1) wn: vec3f,
  @location(2) @interpolate(flat) mask: u32
};

fn deformAt(xz: vec2f) -> vec4f {
  let uv = mapUV(xz);
  return textureSampleLevel(tDeform, sClamp, uv, 0.0) * inMap(uv);
}

@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f) -> TV {
  var o: TV;
  o.wp = p;
  let uv = mapUV(p.xz);
  let k = inMap(uv);
  o.wp.y -= deformAt(p.xz).r * step(0.05, p.y);
  o.wn = n.xyz;
  o.pos = F.viewProj * vec4f(o.wp, 1.0);
  o.mask = lampMask(o.wp, 1.5);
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
  let tm = textureSampleLevel(tTerrain, sClamp, uv, 0.0);
  if (k > 0.0) {
    let nn = vec3f(tm.g, sqrt(max(0.0, 1.0 - tm.g * tm.g - tm.b * tm.b)), tm.b);
    gn = normalize(mix(gn, nn, k));
  }
  let path = textureSample(tPath, sClamp, uv).r * k;
  let df = deformAt(i.wp.xz);
  var s = snowSurf(i.wp, gn, 1.0);
  let rip = textureSample(tNoise, sWrap, i.wp.xz * vec2f(0.055, 0.16)).g * 0.16
    * smoothstep(150.0, 30.0, d);
  s.n = bump(s.n, i.wp, rip, 1.0);
  if (path > 0.01) {
    let f = textureSample(tNoise, sWrap, i.wp.xz * 0.62).b;
    let f2 = textureSample(tNoise, sWrap, i.wp.zx * 0.29 + 0.4).r;
    let e = smoothstep(0.15, 0.75, path + (f2 - 0.5) * 0.4);
    s.n = bump(s.n, i.wp, (f * 0.20 + f2 * 0.1 - 0.2) * e, 1.0);
    s.alb *= mix(vec3f(1.0), vec3f(0.66, 0.70, 0.78), e * (0.55 + 0.45 * (1.0 - f)));
    s.ao *= 1.0 - 0.35 * e * (1.0 - f);
  }
  let tx = 1.0 / vec2f(textureDimensions(tDeform));
  let e1 = MAP_SIZE * tx.x;
  let hx = textureSampleLevel(tDeform, sClamp, uv + vec2f(tx.x, 0.0), 0.0).r
    - textureSampleLevel(tDeform, sClamp, uv - vec2f(tx.x, 0.0), 0.0).r;
  let hz = textureSampleLevel(tDeform, sClamp, uv + vec2f(0.0, tx.y), 0.0).r
    - textureSampleLevel(tDeform, sClamp, uv - vec2f(0.0, tx.y), 0.0).r;
  s.n = normalize(s.n + vec3f(hx, 0.0, hz) * k / (2.0 * e1) * 1.3);
  s.ao *= 1.0 - 0.55 * smoothstep(0.02, 0.3, df.r);
  s.emi += F.birdCol * (df.g * df.g * 2.6 + pow(df.g, 6.0) * 5.0);
  let rock = smoothstep(0.62, 0.48,
    gn.y + (textureSample(tNoise, sWrap, i.wp.xz * 0.021).g - 0.5) * 0.35)
    * smoothstep(12.0, 40.0, i.wp.y);
  s.alb = mix(s.alb, vec3f(0.075, 0.085, 0.105), rock);
  s.snow = 1.0 - rock;
  s.sss *= 1.0 - rock;
  var c = shade(s, i.wp, gn, V, i.mask);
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

export async function createScene(ctx, maps) {
  const { device } = ctx
  const terrain = buildTerrain()
  const tv = ctx.buffer(terrain.v, GPUBufferUsage.VERTEX)
  const ti = ctx.buffer(terrain.i, GPUBufferUsage.INDEX)
  const TL = [
    {
      arrayStride: 16,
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
  const mm = ctx.shader(MATERIALS + MESH_WGSL, 'mesh')
  const tm = ctx.shader(
    MATERIALS +
      TERRAIN_WGSL +
      'struct TOut { @builtin(position) pos: vec4f, @location(0) y: f32 };',
    'terrain'
  )
  const B = [VERTEX_LAYOUT, INSTANCE_LAYOUT]
  const L0 = device.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL] })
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
                  .replace('i.id == 6u', 'false')
                  .replace('material(i.id,', `material(${id}u,`),
              `material ${id}`
            ),
            buffers: B,
            refl: false,
          })
          .then(p => p.main)
      )
    )
  const [mesh, big, leaf, ter, mMoon, tMoon, mTop, tTop] = await Promise.all([
    split(MATERIALS + MESH_WGSL, {
      label: 'mesh',
      buffers: B,
      cullMode: 'none',
    }),
    fast(MESH_WGSL),
    ctx.pipelines({
      label: 'foliage',
      module: ctx.shader(
        MESH_WGSL.slice(0, MESH_WGSL.indexOf('@fragment fn fs(i: VOut)')) +
          FOLIAGE_WGSL,
        'foliage'
      ),
      vs: 'vsLeaf',
      fs: 'fsLeaf',
      buffers: B,
      cullMode: 'none',
    }),
    split(
      MATERIALS +
        TERRAIN_WGSL +
        'struct TOut { @builtin(position) pos: vec4f, @location(0) y: f32 };',
      { label: 'terrain', buffers: TL, layouts: [pBGL], cullMode: 'back' }
    ),
    depthOnly(L0, mm, B, 'vsMoon'),
    depthOnly(L1, tm, TL, 'vsMoon'),
    top(mm, B, L0),
    top(tm, TL, L1),
  ])
  const items = []
  const moonProj = (() => {
    const c = [0, 4, -18]
    const d = MOON_DIR
    const view = lookAt(v3.mad(c, d, 160), c, [0, 1, 0])
    return mulM(ortho(-72, 72, -46, 46, 10, 320), view)
  })()
  const cull = (it, planes) => {
    const R = it.runs
    R.length = 0
    if (!it.count) return
    if (!planes || !it.groups) {
      R.push(0, it.count)
      return
    }
    let from = 0
    let count = 0
    for (const g of it.groups) {
      let out = false
      for (let k = 0; k < 4 && !out; k++) {
        const q = planes[k]
        out = q[0] * g.x + q[1] * g.y + q[2] * g.z + q[3] < -g.r
      }
      if (out) {
        if (count) R.push(from, count)
        count = 0
      } else {
        if (!count) from = g.from
        count += g.count
      }
    }
    if (count) R.push(from, count)
  }
  const drawGround = (p, planes) => {
    let from = 0
    let count = 0
    for (const g of terrain.chunks) {
      let out = g.hi[1] < 0
      for (let k = 0; k < 4 && !out; k++) {
        const q = planes[k]
        out =
          q[0] * g[q[0] > 0 ? 'hi' : 'lo'][0] +
            q[1] * g[q[1] > 0 ? 'hi' : 'lo'][1] +
            q[2] * g[q[2] > 0 ? 'hi' : 'lo'][2] +
            q[3] <
          0
      }
      if (out) {
        if (count) p.drawIndexed(count, 1, from)
        count = 0
      } else {
        if (!count) from = g.from
        count += g.count
      }
    }
    if (count) p.drawIndexed(count, 1, from)
  }
  const seen = (view, planes) => {
    const l = items.filter(i => i.views.includes(view))
    for (const i of l) cull(i, planes)
    return l
  }
  const drawItems = (p, list, mat) => {
    for (const it of list) {
      const r = mat === undefined ? null : it.ranges[mat]
      const runs = it.runs
      if (r === undefined || !it.n || !runs.length) continue
      p.setVertexBuffer(0, it.vb)
      p.setVertexBuffer(1, it.ib)
      p.setIndexBuffer(it.xb, 'uint32')
      for (let k = 0; k < runs.length; k += 2)
        p.drawIndexed(r ? r[1] : it.n, runs[k + 1], r ? r[0] : 0, 0, runs[k])
    }
  }
  return {
    moonProj,
    items,
    add(m, instances, { views = 'mrst', label = '', foliage = false } = {}) {
      let groups = null
      if (instances.length > 24 && views) {
        const cells = new Map()
        const R0 = Math.hypot(
          ...[0, 1, 2].map(d =>
            Math.max(Math.abs(m.min[d]), Math.abs(m.max[d]))
          )
        )
        for (const t of instances) {
          const k = Math.floor(t.x / 36) + ',' + Math.floor(t.z / 36)
          cells.has(k) ? cells.get(k).push(t) : cells.set(k, [t])
        }
        groups = []
        let from = 0
        for (const c of cells.values()) {
          const mid = k =>
            (Math.min(...c.map(t => t[k])) + Math.max(...c.map(t => t[k]))) / 2
          const x = mid('x')
          const y = mid('y')
          const z = mid('z')
          groups.push({
            x,
            y,
            z,
            from,
            count: c.length,
            r: Math.max(
              ...c.map(
                t => Math.hypot(t.x - x, t.y - y, t.z - z) + R0 * (t.s ?? 1)
              )
            ),
          })
          from += c.length
        }
        instances = [...cells.values()].flat()
      }
      const a = new Float32Array(instances.length * 8)
      instances.forEach((t, k) =>
        a.set(
          [
            t.x,
            t.y,
            t.z,
            t.s ?? 1,
            t.yaw ?? 0,
            t.id ?? 0,
            t.seed ?? 0,
            t.sway ?? 0,
          ],
          k * 8
        )
      )
      const attr = new Uint8Array(m.vertices)
      const ranges = {}
      let indices = m.indices
      if (!foliage && views) {
        const by = Object.fromEntries([...BIG, 'rest'].map(id => [id, []]))
        for (let t = 0; t < indices.length; t += 3)
          (by[attr[indices[t] * 20 + 16]] ?? by.rest).push(
            indices[t],
            indices[t + 1],
            indices[t + 2]
          )
        indices = new Uint32Array(m.indexCount)
        let at = 0
        for (const [k, l] of Object.entries(by)) {
          if (!l.length) continue
          indices.set(l, at)
          ranges[k] = [at, l.length]
          at += l.length
        }
      }
      const it = {
        label,
        foliage,
        ranges,
        groups,
        vb: ctx.buffer(new Uint8Array(m.vertices), GPUBufferUsage.VERTEX),
        xb: ctx.buffer(indices, GPUBufferUsage.INDEX),
        ib: ctx.buffer(a, GPUBufferUsage.VERTEX),
        n: m.indexCount,
        count: instances.length,
        views,
        data: a,
        runs: [],
      }
      it.update = () => device.queue.writeBuffer(it.ib, 0, a)
      items.push(it)
      return it
    },
    draw(pass, kind, state, vp, box = [-1, -1, 1, 1]) {
      const planes = [
        [1, 0, -box[0]],
        [-1, 0, box[2]],
        [0, 1, -box[1]],
        [0, -1, box[3]],
      ].map(([a, b, w]) => {
        const q = [0, 1, 2, 3].map(
          c => w * vp[c * 4 + 3] + a * vp[c * 4] + b * vp[c * 4 + 1]
        )
        const l = Math.hypot(q[0], q[1], q[2])
        return q.map(v => v / l)
      })
      pass.setPipeline(ter[kind])
      pass.setBindGroup(1, pBG)
      pass.setVertexBuffer(0, tv)
      pass.setIndexBuffer(ti, 'uint32')
      drawGround(pass, planes)
      const all = seen(kind === 'main' ? 'm' : 'r', planes)
      const solid = all.filter(i => !i.foliage)
      const plants = all.filter(i => i.foliage)
      if (kind === 'refl') {
        pass.setPipeline(mesh.refl)
        drawItems(pass, solid)
      } else {
        BIG.forEach((id, k) => {
          const l = solid.filter(i => i.ranges[id])
          if (l.length) {
            pass.setPipeline(big[k])
            drawItems(pass, l, id)
          }
        })
        pass.setPipeline(mesh.main)
        drawItems(pass, solid, 'rest')
      }
      pass.setPipeline(leaf[kind])
      drawItems(pass, plants)
    },
    bakeStatic(blankGroup) {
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
      p.setBindGroup(1, pBG)
      p.setPipeline(tMoon)
      p.setVertexBuffer(0, tv)
      p.setIndexBuffer(ti, 'uint32')
      p.drawIndexed(terrain.i.length)
      p.setPipeline(mMoon)
      drawItems(p, seen('s'))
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
      p.setBindGroup(1, pBG)
      p.setPipeline(tTop)
      p.setVertexBuffer(0, tv)
      p.setIndexBuffer(ti, 'uint32')
      p.drawIndexed(terrain.i.length)
      p.setPipeline(mTop)
      drawItems(p, seen('t'))
      p.end()
      const K = ctx.light ? 4 : 8
      const calm = ctx.texture(
        moon.width / K,
        moon.height / K,
        'rg32float',
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      )
      const cw = device.createShaderModule({ code: CALM_WGSL(K) })
      const cp = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: cw },
        fragment: { module: cw, targets: [{ format: 'rg32float' }] },
      })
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
      p.setPipeline(cp)
      p.setBindGroup(
        0,
        device.createBindGroup({
          layout: cp.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: moon.createView() }],
        })
      )
      p.draw(3)
      p.end()
      const m = device.createShaderModule({ code: SKYVIS_WGSL })
      const pipe = device.createComputePipeline({
        layout: 'auto',
        compute: { module: m, entryPoint: 'main' },
      })
      const c = e.beginComputePass()
      c.setPipeline(pipe)
      c.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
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
      return { moon, occ, calm }
    },
  }
}

function buildTerrain() {
  const N = 440
  const M = 400
  const map = (u, a, b, p) =>
    Math.sign(u) * (a * Math.abs(u) + b * Math.abs(u) ** p)
  const v = new ArrayBuffer((N + 1) * (M + 1) * 16)
  const f = new Float32Array(v)
  const s = new Int8Array(v)
  const H = new Float32Array((N + 1) * (M + 1))
  const X = i => map((i / N) * 2 - 1, 78, 520, 5)
  const Z = j => {
    const t = j / M
    return t > 0.72
      ? -14 + ((t - 0.72) / 0.28) * 92
      : -14 - map((0.72 - t) / 0.72, 118, 560, 4)
  }
  for (let j = 0; j <= M; j++)
    for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i
      const x = X(i)
      const z = Z(j)
      H[k] = terrainH(x, z)
      f[k * 4] = x
      f[k * 4 + 1] = H[k]
      f[k * 4 + 2] = z
    }
  for (let j = 0; j <= M; j++)
    for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i
      const i0 = Math.max(0, i - 1)
      const i1 = Math.min(N, i + 1)
      const j0 = Math.max(0, j - 1)
      const j1 = Math.min(M, j + 1)
      const W = N + 1
      const nx = -(H[j * W + i1] - H[j * W + i0]) / (X(i1) - X(i0))
      const nz = -(H[j1 * W + i] - H[j0 * W + i]) / (Z(j1) - Z(j0))
      const l = Math.hypot(nx, 1, nz)
      s[k * 16 + 12] = (nx / l) * 127
      s[k * 16 + 13] = 127 / l
      s[k * 16 + 14] = (nz / l) * 127
    }
  const C = 20
  const I = new Uint32Array(N * M * 6)
  const chunks = []
  let q = 0
  for (let J = M - C; J >= 0; J -= C)
    for (let L = 0; L < N; L += C) {
      const from = q
      const lo = [1e9, 1e9, 1e9]
      const hi = [-1e9, -1e9, -1e9]
      for (let j = J; j <= J + C; j++)
        for (let i = L; i <= L + C; i++)
          for (let c = 0; c < 3; c++) {
            const x = f[(j * (N + 1) + i) * 4 + c]
            if (x < lo[c]) lo[c] = x
            if (x > hi[c]) hi[c] = x
          }
      for (let s = L; s < L + C; s += 10)
        for (let j = J; j < J + C; j++)
          for (let i = s; i < s + 10; i++) {
            const a = j * (N + 1) + i
            const b = a + 1
            const c = a + N + 1
            const d = c + 1
            I.set([a, c, b, b, c, d], q)
            q += 6
          }
      lo[1] -= 0.6
      hi[1] += 0.2
      chunks.push({ from, count: q - from, lo, hi })
    }
  return { v: new Uint8Array(v), i: I, chunks }
}
