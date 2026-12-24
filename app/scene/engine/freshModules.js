const STAGES = ['vertex', 'fragment', 'compute']

export const mapModules = (pipeline, change) => {
  const stages = STAGES.filter(name => pipeline[name]).map(name => {
    const stage = pipeline[name]
    return [name, { ...stage, module: change(stage.module) }]
  })
  return { ...pipeline, ...Object.fromEntries(stages) }
}

export const withFreshModules = (device, pipeline) => {
  const modules = new Map()
  return mapModules(pipeline, code => {
    if (!modules.has(code)) {
      modules.set(code, device.createShaderModule({ code }))
    }
    return modules.get(code)
  })
}
