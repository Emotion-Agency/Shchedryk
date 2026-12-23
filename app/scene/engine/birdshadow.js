import { MAP } from './world.js'
import { FRAME_BYTES } from './wgsl/common.js'

const N = 1024

const COPY = `
@group(0) @binding(0) var occ: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) f32 {
  return textureLoad(occ, min(vec2u(p.xy), textureDimensions(occ) - 1u), 0).r;
}`

async function createHeights(ctx) {
  const { device } = ctx
  const side = ctx.light ? 1024 : 2048
  const format = 'r16float'
  const module = device.createShaderModule({ label: 'heights', code: COPY })
  const pipe = await device.createRenderPipelineAsync({
    label: 'heights',
    layout: 'auto',
    vertex: { module },
    fragment: { module, targets: [{ format }] },
  })
  const view = ctx
    .texture(
      side,
      side,
      format,
      GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    )
    .createView()
  return {
    view,
    copy(occView) {
      const enc = device.createCommandEncoder()
      const p = enc.beginRenderPass({
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }],
      })
      p.setPipeline(pipe)
      p.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: occView }],
        })
      )
      p.draw(3)
      p.end()
      device.queue.submit([enc.finish()])
    },
  }
}

export async function createBirdShadow(ctx) {
  const { device } = ctx
  const C = GPUShaderStage.COMPUTE
  const own = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { minBindingSize: FRAME_BYTES } },
      { binding: 1, visibility: C, sampler: {} },
      { binding: 2, visibility: C, texture: {} },
      {
        binding: 3,
        visibility: C,
        storageTexture: { format: 'rgba16float', access: 'write-only' },
      },
    ],
  })
  const struct = ctx.COMMON.slice(
    ctx.COMMON.indexOf('struct Light'),
    ctx.COMMON.indexOf('@group(0) @binding(0)')
  )
  const module = device.createShaderModule({
    label: 'bird shadow',
    code: `${struct}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var occ: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;

fn outside(q: vec4f, x: f32, z: f32) -> bool {
  return max(q.y * -2.0, q.y * 60.0) + q.x * x + q.z * z + q.w < -4.0 * length(q.xyz);
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = id.xy + vec2u(max((F.birdPos.xz - F.birdRadius - vec2f(${MAP.minX.toFixed(1)}, ${MAP.minZ.toFixed(1)})) * ${(N / MAP.size).toFixed(4)},
    vec2f(0.0))) / 8u * 8u;
  if (any(g >= vec2u(${N}u))) {
    return;
  }
  let p = (vec2f(g.xy) + 0.5) * ${(MAP.size / N).toFixed(6)} + vec2f(${MAP.minX.toFixed(1)}, ${MAP.minZ.toFixed(1)});
  let d = F.birdPos.xz - p;
  let L = length(d);
  var o = vec4f(-90.0, 0.1, 0.0, 0.0);
  let M = transpose(F.viewProj);
  if (L < F.birdRadius && F.birdLevel > 0.001 && !outside(M[3] + M[0], p.x, p.y)
    && !outside(M[3] - M[0], p.x, p.y)) {
    let far = L - 0.9;
    for (var i = 0; i < 40; i++) {
      let t = (f32(i) + 0.5) / 40.0;
      let r = 0.45 + (far - 0.45) * t * (0.4 + 0.6 * t);
      if (r >= far) {
        break;
      }
      let s = r / L;
      let h = textureSampleLevel(occ, smp, (p + d * s - vec2f(${MAP.minX.toFixed(1)}, ${MAP.minZ.toFixed(1)})) / ${MAP.size.toFixed(1)}, 0.0).r;
      let y = (h - F.birdPos.y * s) / (1.0 - s);
      if (y > o.x) {
        o.x = y;
        o.y = clamp(0.42 * s / (1.0 - s), 0.07, 2.5);
      }
    }
    o.x = min(o.x, 200.0);
  }
  textureStore(dst, g.xy, o);
}`,
  })
  const [pipe, heights] = await Promise.all([
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [own] }),
      compute: { module, entryPoint: 'main' },
    }),
    createHeights(ctx),
  ])
  const map = ctx.texture(
    N,
    N,
    'rgba16float',
    GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
  )
  const view = map.createView()
  let bg
  return {
    map,
    view,
    bind(ubo, occView) {
      heights.copy(occView)
      bg = device.createBindGroup({
        layout: own,
        entries: [
          { binding: 0, resource: { buffer: ubo } },
          { binding: 1, resource: ctx.sClamp },
          { binding: 2, resource: heights.view },
          { binding: 3, resource: view },
        ],
      })
    },
    encode(enc, state, timestampWrites) {
      if (state.bird.level <= 0.001) return
      const p = enc.beginComputePass({ timestampWrites })
      p.setPipeline(pipe)
      p.setBindGroup(0, bg)
      const n = Math.min(
        N / 8,
        Math.ceil((state.bird.radius * 2 * N) / MAP.size / 8) + 2
      )
      p.dispatchWorkgroups(n, n)
      p.end()
    },
  }
}
