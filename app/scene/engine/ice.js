import { MATERIALS } from './wgsl/materials.js'
import { LAKE, lakeD } from './world.js'

const X0 = LAKE.x - LAKE.rx - 8
const Z0 = LAKE.z - LAKE.rz - 6
const SX = (LAKE.rx + 8) * 2
const SZ = (LAKE.rz + 6) * 2
const CW = 2048
const CH = Math.round((CW * SZ) / SX)
const AREA = `vec4f(${[X0, Z0, SX, SZ].map(v => v.toFixed(2)).join(', ')})`

const shoreline = (corners, beyond) =>
  Array.from({ length: corners }, (_, k) => {
    const a = (k / corners) * Math.PI * 2
    const dx = Math.cos(a) * LAKE.rx
    const dz = Math.sin(a) * LAKE.rz
    const r = 1 + (beyond - lakeD(LAKE.x + dx, LAKE.z + dz)) / 17
    return [LAKE.x + dx * r, LAKE.z + dz * r]
  })

const zigzag = l => l.map((_, i) => l.at(i % 2 ? (i + 1) / 2 : -i / 2))

const SHEET = zigzag(shoreline(16, 5))
const BARE = shoreline(40, 3)

const CRACKS = `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn vor(p: vec2f) -> vec2f {
  let i = floor(p);
  let f = fract(p);
  var mg = vec2f(0.0);
  var mr = vec2f(0.0);
  var md = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y));
      let r = g + hash22(i + g) - f;
      let d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }
  md = 8.0;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let g = mg + vec2f(f32(x), f32(y));
      let r = g + hash22(i + g) - f;
      if (dot(mr - r, mr - r) > 1e-5) {
        md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec2f(md, hash21(i + mg));
}

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let A = ${AREA};
  let P = A.xy + p.xy / vec2f(${CW}.0, ${CH}.0) * A.zw;
  let w = (vec2f(textureSampleLevel(tNoise, sWrap, P * 0.035, 0.0).g,
    textureSampleLevel(tNoise, sWrap, P.yx * 0.03 + 0.5, 0.0).g) - 0.5) * 6.0;
  return vec4f(vor(P * 0.13 + w * 0.35).x, vor(P * 0.42 + w * 0.6 + 7.0).x, 0.0, 1.0);
}`

const WGSL = `
@group(1) @binding(0) var tRefl: texture_2d<f32>;
@group(1) @binding(1) var tCrack: texture_2d<f32>;

const SHEET = array(${SHEET.map(p => `vec2f(${p.map(v => v.toFixed(2)).join(', ')})`).join(', ')});

struct O {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f
};

@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  var o: O;
  let q = SHEET[i];
  o.wp = vec3f(q.x, 0.0, q.y);
  o.pos = F.viewProj * vec4f(o.wp, 1.0);
  return o;
}

fn mirrored(uv: vec2f, rough: f32) -> vec3f {
  var c = vec3f(0.0);
  var w = 0.0;
  for (var k = -2; k <= 2; k++) {
    let a = exp(-f32(k * k) * 0.45);
    c += a * textureSampleLevel(tRefl, sClamp, uv + vec2f(0.0, f32(k) * rough * 0.017), rough * 3.6).rgb;
    w += a;
  }
  return c / w;
}

fn bareIce(P: vec3f, V: vec3f, dist: f32, at: vec2f, heat: f32, lamps: u32) -> vec3f {
  let nz = textureSample(tNoise, sWrap, P.xz * 0.035);
  let nf = textureSample(tNoise, sWrap, P.xz * 0.31);
  let A = ${AREA};
  let cr = textureSampleLevel(tCrack, sClamp, (P.xz - A.xy) / A.zw, 0.0).rg;
  let aa = dist * 0.0011;
  let k1 = smoothstep(0.012 + aa, 0.0, cr.r) * smoothstep(0.25, 0.6, nf.g + nz.r * 0.4);
  let k2 = smoothstep(0.02 + aa * 2.0, 0.0, cr.g) * smoothstep(0.52, 0.7, nz.g) * 0.6;
  let crack = max(k1, k2);
  let veil = smoothstep(0.35, 0.0, cr.r) * 0.10 * nf.g;
  let wob = (vec2f(textureSample(tNoise, sWrap, P.xz * 0.11).g,
    textureSample(tNoise, sWrap, P.zx * 0.11 + 0.3).g) - 0.5) * 0.05;
  let n = normalize(vec3f(wob.x + crack * 0.05, 1.0, wob.y));
  let rough = sat(0.16 + 0.5 * nf.g * nf.g + veil + heat * 0.3);
  let fr = 0.045 + 0.955 * pow(1.0 - sat(dot(V, n)), 4.2);
  var s: Surf;
  s.alb = mix(vec3f(0.012, 0.040, 0.060), vec3f(0.050, 0.120, 0.150), nz.g)
    + (crack * 0.35 + veil) * vec3f(0.55, 0.75, 0.85);
  s.rough = 0.22 + rough * 0.3;
  s.n = n;
  s.metal = 0.0;
  s.ao = 1.0;
  s.sss = 0.4;
  s.snow = 0.0;
  let b = F.birdPos - P;
  let glow = F.birdCol * F.birdLevel * 1.6 / (dot(b, b) + 4.0) * vec3f(0.55, 0.9, 1.0);
  s.emi = glow * (0.25 + 1.6 * crack + veil * 3.0) + F.birdCol * heat * heat * 2.2;
  let uv = at + wob * vec2f(0.55, 1.2) / max(1.0, dist * 0.02);
  return shade(s, P, vec3f(0.0, 1.0, 0.0), V, lamps) * (1.0 - fr)
    + mirrored(uv, rough) * fr * (1.0 - crack * 0.5);
}

@fragment fn fs(i: O) -> @location(0) vec4f {
  let P = i.wp;
  let map = mapUV(P.xz);
  let shore = textureSampleLevel(tTerrain, sClamp, map, 0.0).a;
  let df = textureSampleLevel(tDeform, sClamp, map, 0.0);
  let streak = textureSample(tNoise, sWrap, P.xz * vec2f(0.018, 0.060) + 0.2).g;
  let sn = sat(smoothstep(-3.4, -0.4, shore + (streak - 0.5) * 5.0)
    + smoothstep(0.60, 0.80, streak) * 0.85) * (1.0 - sat(df.r * 9.0));
  let lamps = lampMask(P);
  let V0 = F.camPos - P;
  let V = normalize(V0);
  let dist = length(V0);
  var c = vec3f(0.0);
  if (sn < 0.8) {
    c = bareIce(P, V, dist, i.pos.xy / F.res, df.g, lamps);
  }
  if (sn > 0.003) {
    let q = snowSurf(P, vec3f(0.0, 1.0, 0.0), 1.0);
    c = mix(c, shade(q, P, vec3f(0.0, 1.0, 0.0), V, lamps), smoothstep(0.0, 0.8, sn));
  }
  return vec4f(mix(c, hazeColor(-V), hazeAmount(dist, 0.0)), 1.0);
}`

const DOWN = `
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let d = 1.0 / vec2f(textureDimensions(t));
  let u = p.xy * 2.0 * d;
  var c = textureSampleLevel(t, s, u, 0.0) * 2.0;
  c += textureSampleLevel(t, s, u + d * vec2f(1.5, 0.5), 0.0)
    + textureSampleLevel(t, s, u + d * vec2f(-0.5, 1.5), 0.0)
    + textureSampleLevel(t, s, u + d * vec2f(-1.5, -0.5), 0.0)
    + textureSampleLevel(t, s, u + d * vec2f(0.5, -1.5), 0.0);
  return c / 6.0;
}`

export function lakeWindow(vp) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const near = 0.3
  const P = BARE.map(([x, z]) =>
    [0, 1, 3].map(r => vp[r] * x + vp[8 + r] * z + vp[12 + r])
  )
  const put = p => {
    const x = p[0] / p[2]
    const y = p[1] / p[2]
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length]
    if (a[2] > near) put(a)
    if (a[2] > near !== b[2] > near) {
      const t = (near - a[2]) / (b[2] - a[2])
      put([0, 1, 2].map(c => a[c] + (b[c] - a[c]) * t))
    }
  })
  if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1 || x1 <= x0) return null
  const m = [0.06, 0.11]
  return [
    Math.max(-1, x0 - m[0]),
    Math.max(-1, y0 - m[1]),
    Math.min(1, x1 + m[0]),
    Math.min(1, y1 + m[1]),
  ]
}

export async function createIce(ctx) {
  const { device } = ctx
  const bgl = device.createBindGroupLayout({
    entries: [0, 1].map(binding => ({
      binding,
      visibility: GPUShaderStage.FRAGMENT,
      texture: {},
    })),
  })
  const pipe = await ctx.pipelines({
    label: 'ice',
    module: ctx.shader(MATERIALS + WGSL, 'ice'),
    layouts: [bgl],
    topology: 'triangle-strip',
    refl: false,
  })
  const dm = device.createShaderModule({ code: DOWN })
  const down = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module: dm },
    fragment: { module: dm, targets: [{ format: ctx.HDR }] },
  })
  const cracks = ctx.texture(
    CW,
    CH,
    'rg16float',
    GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    { label: 'cracks' }
  )
  const crackView = cracks.createView()
  const cm = ctx.shader(CRACKS, 'cracks')
  const crackPipe = await device.createRenderPipelineAsync({
    label: 'cracks',
    layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL] }),
    vertex: { module: cm },
    fragment: { module: cm, targets: [{ format: 'rg16float' }] },
  })
  let bg
  let lv = []
  return {
    bake(group) {
      const enc = device.createCommandEncoder()
      const p = enc.beginRenderPass({
        colorAttachments: [
          {
            view: crackView,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [1, 1, 0, 1],
          },
        ],
      })
      p.setPipeline(crackPipe)
      p.setBindGroup(0, group)
      p.draw(3)
      p.end()
      device.queue.submit([enc.finish()])
    },
    resize(T) {
      bg = device.createBindGroup({
        layout: bgl,
        entries: [
          { binding: 0, resource: T.refl.view },
          { binding: 1, resource: crackView },
        ],
      })
      lv = []
      for (let i = 1; i < T.refl.tex.mipLevelCount; i++)
        lv.push({
          size: [T.refl.tex.width >> i, T.refl.tex.height >> i],
          out: T.refl.tex.createView({ baseMipLevel: i, mipLevelCount: 1 }),
          bg: device.createBindGroup({
            layout: down.getBindGroupLayout(0),
            entries: [
              {
                binding: 0,
                resource: T.refl.tex.createView({
                  baseMipLevel: i - 1,
                  mipLevelCount: 1,
                }),
              },
              { binding: 1, resource: ctx.sClamp },
            ],
          }),
        })
    },
    mips(enc, box) {
      lv.forEach((l, i) => {
        const from = [0, 1].map(c => Math.max(0, (box[c] >> (i + 1)) - 2))
        const to = [0, 1].map(c =>
          Math.min(l.size[c], (box[c + 2] >> (i + 1)) + 3)
        )
        const p = enc.beginRenderPass({
          colorAttachments: [
            {
              view: l.out,
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0, 0, 0, 1],
            },
          ],
        })
        p.setScissorRect(...from, to[0] - from[0], to[1] - from[1])
        p.setPipeline(down)
        p.setBindGroup(0, l.bg)
        p.draw(3)
        p.end()
      })
    },
    draw(p) {
      p.setPipeline(pipe.main)
      p.setBindGroup(1, bg)
      p.draw(SHEET.length)
    },
  }
}
