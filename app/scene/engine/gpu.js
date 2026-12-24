import { compileInParallel } from './compile.js'
import { COMMON, FRAME_BYTES } from './wgsl/common.js'

const HDR = 'rgba16float'
const DEPTH = 'depth32float'
const SAMPLES = 4

export async function createGPU(createCompiler) {
  if (!navigator.gpu) throw new Error('no-webgpu')
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: 'high-performance',
  })
  if (!adapter) throw new Error('no-adapter')
  const want = ['timestamp-query', 'float32-filterable'].filter(f =>
    adapter.features.has(f)
  )
  const device = await adapter.requestDevice({ requiredFeatures: want })
  device.addEventListener('uncapturederror', e => {
    console.error('[webgpu]', e.error.message)
    ;(globalThis.__gpuErrors ??= []).push(e.error.message)
  })
  const stopCompilers = compileInParallel(device, createCompiler)
  const V = GPUShaderStage.VERTEX
  const Fr = GPUShaderStage.FRAGMENT
  const C = GPUShaderStage.COMPUTE
  const all = V | Fr | C
  const tex = (binding, sampleType = 'float') => ({
    binding,
    visibility: all,
    texture: { sampleType },
  })
  const frameBGL = device.createBindGroupLayout({
    label: 'frame',
    entries: [
      {
        binding: 0,
        visibility: all,
        buffer: { type: 'uniform', minBindingSize: FRAME_BYTES },
      },
      { binding: 1, visibility: all, sampler: {} },
      { binding: 2, visibility: all, sampler: {} },
      tex(3),
      tex(4),
      tex(5),
      tex(6),
      tex(7, 'depth'),
      { binding: 8, visibility: all, sampler: { type: 'comparison' } },
      tex(9),
      tex(10, 'unfilterable-float'),
    ],
  })
  const sClamp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  })
  const sWrap = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    maxAnisotropy: 4,
  })
  const sCmp = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    compare: 'less-equal',
  })
  const ctx = {
    adapter,
    device,
    stopCompilers,
    frameBGL,
    sClamp,
    sWrap,
    sCmp,
    COMMON,
    HDR,
    DEPTH,
    SAMPLES,
    shader(code, label = '') {
      const src = COMMON + code
      const m = device.createShaderModule({ code: src, label })
      m.getCompilationInfo().then(i => {
        for (const e of i.messages)
          if (e.type === 'error') {
            const L = src.split('\n')
            const t = `[wgsl ${label}] ${e.message} (${e.lineNum}:${e.linePos})\n> ${L[e.lineNum - 1]}`
            console.error(t)
            ;(globalThis.__gpuErrors ??= []).push(t)
          }
      })
      return m
    },
    buffer(data, usage, label) {
      const b = device.createBuffer({
        size: Math.max(16, (data.byteLength + 3) & ~3),
        usage: usage | GPUBufferUsage.COPY_DST,
        label,
      })
      device.queue.writeBuffer(
        b,
        0,
        data.buffer ?? data,
        data.byteOffset ?? 0,
        data.byteLength
      )
      return b
    },
    empty(size, usage, label) {
      return device.createBuffer({ size, usage, label })
    },
    texture(w, h, format, usage, extra = {}) {
      return device.createTexture({
        size: [w, h, extra.layers ?? 1],
        format,
        usage,
        ...extra,
      })
    },
    frameGroup(ubo, t) {
      return device.createBindGroup({
        layout: frameBGL,
        entries: [
          { binding: 0, resource: { buffer: ubo } },
          { binding: 1, resource: sClamp },
          { binding: 2, resource: sWrap },
          { binding: 3, resource: t.terrain },
          { binding: 4, resource: t.occ },
          { binding: 5, resource: t.noise },
          { binding: 6, resource: t.deform },
          { binding: 7, resource: t.moon },
          { binding: 8, resource: sCmp },
          { binding: 9, resource: t.bird },
          { binding: 10, resource: t.calm },
        ],
      })
    },
    pipelines({
      label,
      module,
      vs = 'vs',
      fs = 'fs',
      buffers = [],
      layouts = [],
      blend,
      depthWrite = true,
      depthCompare = 'greater',
      topology = 'triangle-list',
      cullMode = 'none',
      alphaToCoverage = false,
      main = true,
      refl = true,
      constants,
    }) {
      const layout = device.createPipelineLayout({
        bindGroupLayouts: [frameBGL, ...layouts],
      })
      const mk = (count, cm) =>
        device.createRenderPipelineAsync({
          label,
          layout,
          vertex: { module, entryPoint: vs, buffers },
          fragment: {
            module,
            entryPoint: fs,
            constants,
            targets: [{ format: HDR, blend }],
          },
          primitive: { topology, cullMode: cm },
          depthStencil: {
            format: DEPTH,
            depthWriteEnabled: depthWrite,
            depthCompare,
          },
          multisample: {
            count,
            alphaToCoverageEnabled: alphaToCoverage && count > 1,
          },
        })
      const flip = { none: 'none', back: 'front', front: 'back' }
      return Promise.all([
        main ? mk(SAMPLES, cullMode) : null,
        refl ? mk(1, flip[cullMode]) : null,
      ]).then(([main, r]) => ({ main, refl: r }))
    },
    compute(module, entryPoint, layouts = [], label = entryPoint) {
      return device.createComputePipelineAsync({
        label,
        layout: device.createPipelineLayout({
          bindGroupLayouts: [frameBGL, ...layouts],
        }),
        compute: { module, entryPoint },
      })
    },
  }
  return ctx
}

export const BLEND = {
  add: {
    color: { srcFactor: 'one', dstFactor: 'one' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  },
  premul: {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  },
}
