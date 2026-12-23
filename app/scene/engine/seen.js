import { FrameUniforms, newState } from './frame.js'
import { rng, lerp } from './math.js'
import { PLACED } from './wgsl/placed.js'

const W = 4096
const H = 2352
const FOV = 2 * Math.atan(1.09)
const TRACK_DEPTH = 0.3
const FINE_MESH = 1500

const MARK_WGSL = `
struct Mark {
  @builtin(position) pos: vec4f,
  @location(0) y: f32,
  @location(1) @interpolate(flat) corner: u32
};

@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> Mark {
  let p = placed(i, k).wp;
  return Mark(F.viewProj * vec4f(p, 1.0), p.y, places[k].corner + i);
}

@vertex fn vsGround(@builtin(vertex_index) i: u32, @location(0) p: vec3f) -> Mark {
  let y = p.y - F.birdPress * ${TRACK_DEPTH} * step(0.05, p.y);
  return Mark(F.viewProj * vec4f(p.x, y, p.z, 1.0), y, i);
}

@fragment fn fs(i: Mark) -> @location(0) vec4u {
  if (i.y < F.clipY) {
    discard;
  }
  return vec4u(i.corner + 1u);
}`

const COLLECT_WGSL = `
@group(0) @binding(0) var marks: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> seen: array<atomic<u32>>;

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let mark = textureLoad(marks, g.xy, 0).r;
  if (mark == 0u) {
    return;
  }
  let corner = mark - 1u;
  let bit = 1u << (corner & 31u);
  if ((atomicLoad(&seen[corner >> 5u]) & bit) == 0u) {
    atomicOr(&seen[corner >> 5u], bit);
  }
}`

function eyesOf(random, scale = 1) {
  const eyes = []
  const add = (count, at) => {
    const n = Math.round(count * scale)
    for (let i = 0; i < n; i++) eyes.push(at((i + 0.5) / n))
  }
  const intro = t => [lerp(6, 0, t), lerp(30, 12, t), lerp(96, 62, t)]
  const title = t => [lerp(-4.4, 4.4, t), random.range(9.3, 12.7), 61]
  const perch = t => [lerp(7, 0, t), lerp(9.5, 6.4, t), lerp(28, 58, t)]
  const finale = t => [lerp(-6.3, 6.3, t), random.range(6, 6.8), 58]
  const flight = t => {
    const deep = random()
    const zoom = Math.max(0, random.range(-0.6, 1))
    return [
      lerp(-13, 15, t),
      10.6 + 2.2 * (deep - zoom),
      54 - 20 * deep - 17 * zoom,
    ]
  }
  add(3, intro)
  add(6, title)
  add(3, perch)
  add(6, finale)
  add(16, flight)
  add(8, t => [lerp(-12, 14.4, t), 10.4, 18.4])
  add(6, t => [lerp(-11, 14.4, t), 10.2, 26])
  add(4, t => [lerp(9.5, 14.4, t), 12.7, 34])
  return eyes
}

export async function findSeen(
  ctx,
  { layout, placed, ground, items, corners }
) {
  const { device } = ctx
  const module = device.createShaderModule({
    label: 'seen',
    code: `${ctx.COMMON.slice(
      ctx.COMMON.indexOf('struct Light'),
      ctx.COMMON.indexOf('@group(0) @binding(1)')
    )}${PLACED}${MARK_WGSL}`,
  })
  const frameLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: {},
      },
    ],
  })
  const marking = (entryPoint, cullMode, buffers = []) =>
    device.createRenderPipelineAsync({
      label: 'seen',
      layout: device.createPipelineLayout({
        bindGroupLayouts: [frameLayout, layout],
      }),
      vertex: { module, entryPoint, buffers },
      fragment: { module, targets: [{ format: 'r32uint' }] },
      primitive: { cullMode },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'greater',
      },
    })
  const [thing, land, mirroredLand, collect] = await Promise.all([
    marking('vs', 'none'),
    marking('vsGround', 'back', ground.layout),
    marking('vsGround', 'front', ground.layout),
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: COLLECT_WGSL }) },
    }),
  ])
  const target = (format, usage) =>
    ctx.texture(W, H, format, usage | GPUTextureUsage.RENDER_ATTACHMENT)
  const marks = target('r32uint', GPUTextureUsage.TEXTURE_BINDING)
  const depth = target('depth32float', 0)
  const uniforms = new FrameUniforms(device)
  const frame = device.createBindGroup({
    layout: frameLayout,
    entries: [{ binding: 0, resource: { buffer: uniforms.buffer } }],
  })
  const random = rng(61)
  const calm = newState()
  const aim = (eye, isMirrored, isTracked) => {
    const time = random.range(0, 60)
    const state = {
      ...calm,
      time,
      eye,
      target: [eye[0], eye[1] - 0.045, eye[2] - 1],
      fov: FOV,
      bird: { ...calm.bird, press: isTracked ? 1 : 0 },
      wind: [0.75 + 0.45 * Math.sin(time), 0, 0.28],
    }
    placed.stir(state)
    uniforms.write(state, W, H, {
      mirror: isMirrored,
      clipY: isMirrored ? 0 : -1e6,
    })
  }
  const look = (isMirrored, things, sum) => {
    const enc = device.createCommandEncoder()
    const p = enc.beginRenderPass({
      colorAttachments: [
        {
          view: marks.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
      depthStencilAttachment: {
        view: depth.createView(),
        depthClearValue: 0,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    })
    p.setBindGroup(0, frame)
    p.setBindGroup(1, placed.group)
    p.setPipeline(isMirrored ? mirroredLand : land)
    p.setVertexBuffer(0, ground.vertices)
    p.setIndexBuffer(ground.indices, 'uint32')
    p.drawIndexed(ground.count)
    p.setPipeline(thing)
    p.setIndexBuffer(placed.indices, 'uint32')
    for (const it of things) p.drawIndexed(it.n, it.count, it.from, 0, it.place)
    p.end()
    const c = enc.beginComputePass()
    c.setPipeline(collect)
    c.setBindGroup(0, sum)
    c.dispatchWorkgroups(W / 8, H / 8)
    c.end()
    device.queue.submit([enc.finish()])
  }
  const survey = async (isMirrored, looks) => {
    const size = Math.ceil(corners / 32) * 4
    const seen = ctx.empty(
      size,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
    )
    const read = ctx.empty(
      size,
      GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    )
    const sum = device.createBindGroup({
      layout: collect.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: marks.createView() },
        { binding: 1, resource: { buffer: seen } },
      ],
    })
    for (const { eyes, things } of looks)
      eyes.forEach((eye, i) => {
        aim(eye, isMirrored, i % 2 > 0)
        look(isMirrored, things, sum)
      })
    const enc = device.createCommandEncoder()
    enc.copyBufferToBuffer(seen, 0, read, 0, size)
    device.queue.submit([enc.finish()])
    await read.mapAsync(GPUMapMode.READ)
    const bits = new Uint32Array(read.getMappedRange()).slice()
    seen.destroy()
    read.destroy()
    if (!bits.some(Boolean)) throw new Error('The survey saw nothing')
    return corner => (bits[corner >> 5] >>> (corner & 31)) & 1
  }
  const looksAt = view => {
    const things = items.filter(it => it.views.includes(view))
    const detailed = things.filter(it => !it.foliage || it.n > FINE_MESH)
    return [
      { eyes: eyesOf(random), things },
      { eyes: eyesOf(random, 1.5), things: detailed },
    ]
  }
  try {
    const [main, refl] = await Promise.all([
      survey(false, looksAt('m')),
      survey(true, looksAt('r')),
    ])
    return { main, refl }
  } finally {
    marks.destroy()
    depth.destroy()
    uniforms.buffer.destroy()
  }
}
