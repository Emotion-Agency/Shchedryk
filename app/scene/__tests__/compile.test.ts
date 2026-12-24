import { afterEach, describe, expect, it, vi } from 'vitest'
import { compileInParallel } from '../engine/compile.js'

type Message = { pipeline: { vertex: { module: string } } }

const createDevice = () => ({
  features: new Set(['timestamp-query']),
  createShaderModule: vi.fn(({ code }) => ({ code })),
  createBindGroupLayout: vi.fn(() => ({})),
  createPipelineLayout: vi.fn(() => ({})),
  createRenderPipelineAsync: vi.fn(async descriptor => descriptor),
  createComputePipelineAsync: vi.fn(async descriptor => descriptor),
})

const createWorkers = () => {
  const sent: Message[] = []
  const terminate = vi.fn()
  const create = () => {
    const worker = {
      onmessage: () => {},
      terminate,
      postMessage: (message: Message) => {
        sent.push(message)
        setTimeout(() => worker.onmessage())
      },
    }
    return worker
  }
  return { sent, terminate, create }
}

const pipelineOf = (
  device: ReturnType<typeof createDevice>,
  code: string,
  count: number
) => {
  const module = device.createShaderModule({ code })
  return {
    layout: 'auto',
    vertex: { module },
    fragment: { module },
    multisample: { count },
  }
}

describe('compiling in parallel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('leaves a browser that compiles in parallel by itself alone', async () => {
    vi.stubGlobal('navigator', { vendor: 'Google Inc.' })
    const device = createDevice()
    const { createRenderPipelineAsync } = device
    compileInParallel(device, createWorkers().create)
    expect(device.createRenderPipelineAsync).toBe(createRenderPipelineAsync)
  })

  it('compiles the same code once, and makes every pipeline', async () => {
    vi.stubGlobal('navigator', {
      vendor: 'Apple Computer, Inc.',
      hardwareConcurrency: 8,
    })
    const device = createDevice()
    const { createRenderPipelineAsync } = device
    const workers = createWorkers()
    const stop = compileInParallel(device, workers.create)
    const made = await Promise.all([
      device.createRenderPipelineAsync(pipelineOf(device, 'sky', 4)),
      device.createRenderPipelineAsync(pipelineOf(device, 'sky', 1)),
      device.createRenderPipelineAsync(pipelineOf(device, 'snow', 4)),
    ])
    stop()
    expect(workers.sent.map(({ pipeline }) => pipeline.vertex.module)).toEqual([
      'sky',
      'snow',
    ])
    expect(createRenderPipelineAsync).toHaveBeenCalledTimes(3)
    for (const { vertex, fragment } of made)
      expect(vertex.module).toBe(fragment.module)
    expect(workers.terminate).toHaveBeenCalledTimes(6)
  })

  it('makes a pipeline without workers after they have stopped', async () => {
    vi.stubGlobal('navigator', { vendor: 'Apple Computer, Inc.' })
    const device = createDevice()
    const workers = createWorkers()
    compileInParallel(device, workers.create)()
    await device.createRenderPipelineAsync(pipelineOf(device, 'glow', 1))
    expect(workers.sent).toHaveLength(0)
  })
})
