import { withFreshModules } from './freshModules.js'

let device

const open = async requiredFeatures => {
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: 'high-performance',
  })
  return adapter.requestDevice({ requiredFeatures })
}

const layoutOf = groups =>
  groups === 'auto'
    ? 'auto'
    : device.createPipelineLayout({
        bindGroupLayouts: groups.map(entries =>
          device.createBindGroupLayout({ entries })
        ),
      })

const compile = async ({ features, kind, pipeline }) => {
  device ??= await open(features)
  await device[kind]({
    ...withFreshModules(device, pipeline),
    layout: layoutOf(pipeline.layout),
  })
}

self.onmessage = async ({ data }) => {
  await compile(data).catch(() => {})
  self.postMessage(null)
}
