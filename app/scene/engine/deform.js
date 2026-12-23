import { MAP } from './world.js'

const N = 1280
const MAX = 16

const WGSL = `
struct Stamp {
  a: vec2f,
  b: vec2f,
  radius: f32,
  depth: f32,
  heat: f32,
  rim: f32
};

struct U {
  dt: f32,
  count: f32,
  refill: f32,
  cool: f32,
  x: f32,
  y: f32,
  snow: f32,
  pad: f32,
  stamps: array<Stamp, ${MAX}>
};

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> u: U;

fn seg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let d = b - a;
  let t = clamp(dot(p - a, d) / max(dot(d, d), 1e-5), 0.0, 1.0);
  return distance(p, a + d * t);
}

fn h2(p: vec2f) -> f32 {
  let q = fract(p * vec2f(123.34, 456.21));
  return fract((q.x + dot(q, q + 45.32)) * q.y * 95.43);
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = id.xy + vec2u(u32(u.x), u32(u.y));
  var c = textureLoad(src, g, 0);
  let p = (vec2f(g) + 0.5) * ${(MAP.size / N).toFixed(5)} + vec2f(${MAP.minX.toFixed(1)}, ${MAP.minZ.toFixed(1)});
  c.r = c.r * exp(-u.snow * u.refill);
  c.g = max(0.0, c.g * exp(-u.dt * u.cool) - u.dt * 0.012);
  for (var i = 0; i < i32(u.count); i++) {
    let s = u.stamps[i];
    let d = seg(p, s.a, s.b) + (h2(floor(p * 5.0)) - 0.5) * s.radius * 0.18;
    if (d > s.radius * 2.2) {
      continue;
    }
    let q = d / s.radius;
    let bowl = smoothstep(1.05, 0.35, q);
    c.r = max(c.r, s.depth * bowl);
    let rim = smoothstep(0.75, 1.15, q) * smoothstep(2.0, 1.2, q) * s.rim;
    if (c.r <= 0.02) {
      c.r = min(c.r, -rim);
    }
    c.g = max(c.g, s.heat * smoothstep(1.0, 0.1, q));
  }
  textureStore(dst, g, c);
}`

export async function createDeform(ctx) {
  const { device } = ctx
  const U = GPUTextureUsage
  const module = device.createShaderModule({ code: WGSL, label: 'deform' })
  const pipe = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  })
  const map = ctx.texture(N, N, 'rgba16float', U.TEXTURE_BINDING | U.COPY_DST)
  const work = ctx.texture(N, N, 'rgba16float', U.STORAGE_BINDING | U.COPY_SRC)
  const f = new Float32Array(8 + MAX * 8)
  const ubo = ctx.empty(
    f.byteLength,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
  )
  const bg = device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: map.createView() },
      { binding: 1, resource: work.createView() },
      { binding: 2, resource: { buffer: ubo } },
    ],
  })
  let list = []
  let idle = 1e9
  let warm = []
  let fill = 0
  let marked = null
  const cell = (v, o) => ((v - o) / MAP.size) * N
  const mark = box => {
    marked ??= box
    marked = {
      x0: Math.min(marked.x0, box.x0),
      z0: Math.min(marked.z0, box.z0),
      x1: Math.max(marked.x1, box.x1),
      z1: Math.max(marked.z1, box.z1),
    }
  }
  return {
    map,
    stamp(a, b, { radius = 0.5, depth = 0.22, heat = 0, rim = 0.06 } = {}) {
      if (list.length < MAX)
        list.push([a[0], a[1], b[0], b[1], radius, depth, heat, rim])
    },
    encode(enc, state) {
      idle = list.length ? 0 : idle + state.dt
      if (idle > 240) return
      fill += state.dt
      const all = fill > 0.25
      for (const w of warm) w.left -= state.dt
      warm = warm.filter(w => w.left > 0)
      for (const [ax, az, bx, bz, r] of list) {
        const m = r * 2.4 + 0.3
        const box = {
          x0: Math.min(ax, bx) - m,
          z0: Math.min(az, bz) - m,
          x1: Math.max(ax, bx) + m,
          z1: Math.max(az, bz) + m,
        }
        warm.push({ left: 9, ...box })
        mark(box)
      }
      const boxes = all ? [marked] : warm
      if (!boxes.length) return
      const lim = v => Math.max(0, Math.min(N, v))
      const lo = (k, o) =>
        lim(Math.floor(cell(Math.min(...boxes.map(b => b[k])), o) / 8) * 8)
      const hi = (k, o) =>
        lim(Math.ceil(cell(Math.max(...boxes.map(b => b[k])), o) / 8) * 8)
      const x0 = lo('x0', MAP.minX)
      const y0 = lo('z0', MAP.minZ)
      const x1 = hi('x1', MAP.minX)
      const y1 = hi('z1', MAP.minZ)
      if (x1 <= x0 || y1 <= y0) {
        list = []
        return
      }
      f[0] = state.dt
      f[1] = list.length
      f[2] = 1 / 75
      f[3] = 1 / 3.2
      f[4] = x0
      f[5] = y0
      f[6] = all ? fill : 0
      if (all) fill = 0
      list.forEach((s, i) => f.set(s, 8 + i * 8))
      list = []
      device.queue.writeBuffer(ubo, 0, f)
      const p = enc.beginComputePass()
      p.setPipeline(pipe)
      p.setBindGroup(0, bg)
      p.dispatchWorkgroups((x1 - x0) / 8, (y1 - y0) / 8)
      p.end()
      enc.copyTextureToTexture(
        { texture: work, origin: [x0, y0] },
        { texture: map, origin: [x0, y0] },
        [x1 - x0, y1 - y0]
      )
    },
  }
}
