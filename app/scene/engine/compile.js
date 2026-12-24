import { mapModules, withFreshModules } from './freshModules.js'

const MOST_WORKERS = 6
const KINDS = ['createRenderPipelineAsync', 'createComputePipelineAsync']

const compilesOneByOne = () => navigator.vendor.startsWith('Apple')

const keep = (device, name, read) => {
  const create = device[name].bind(device)
  const kept = new WeakMap()
  device[name] = descriptor => {
    const made = create(descriptor)
    kept.set(made, read(descriptor))
    return made
  }
  return made => kept.get(made)
}

const createPool = (count, createWorker) => {
  const idle = Array.from({ length: count }, createWorker)
  const waiting = []
  let isClosed = false

  const next = worker => {
    const job = waiting.shift()
    if (job) run(worker, job)
    else if (isClosed) worker.terminate()
    else idle.push(worker)
  }

  const run = (worker, { message, done }) => {
    const finish = () => {
      done()
      next(worker)
    }
    worker.onmessage = finish
    worker.onerror = finish
    worker.postMessage(message)
  }

  return {
    run: message =>
      new Promise(done => {
        if (isClosed) return done()
        waiting.push({ message, done })
        if (idle.length) next(idle.pop())
      }),
    close() {
      isClosed = true
      idle.splice(0).forEach(worker => worker.terminate())
    },
  }
}

export function compileInParallel(device, createWorker) {
  if (!compilesOneByOne()) return () => {}
  const cores = navigator.hardwareConcurrency ?? 4
  const pool = createPool(Math.min(MOST_WORKERS, cores - 1), createWorker)
  const features = [...device.features]
  const codeOf = keep(device, 'createShaderModule', ({ code }) => code)
  const entriesOf = keep(
    device,
    'createBindGroupLayout',
    ({ entries }) => entries
  )
  const groupsOf = keep(
    device,
    'createPipelineLayout',
    ({ bindGroupLayouts }) => bindGroupLayouts.map(entriesOf)
  )
  const compiled = new Map()

  const compileAhead = (kind, pipeline) => {
    const { layout, vertex, fragment, compute } = pipeline
    const stages = [vertex, fragment, compute].filter(Boolean)
    const key = JSON.stringify([
      layout,
      stages.map(({ module, entryPoint }) => [module, entryPoint]),
    ])
    if (!compiled.has(key)) {
      compiled.set(key, pool.run({ features, kind, pipeline }))
    }
    return compiled.get(key)
  }

  for (const kind of KINDS) {
    const create = device[kind].bind(device)
    device[kind] = async descriptor => {
      const { layout } = descriptor
      const pipeline = mapModules(descriptor, codeOf)
      await compileAhead(kind, {
        ...pipeline,
        layout: layout === 'auto' ? 'auto' : groupsOf(layout),
      })
      return create({ ...withFreshModules(device, pipeline), layout })
    }
  }
  return pool.close
}
