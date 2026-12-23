import { GLOW } from './wgsl/glow.js'

const MAX_PIXEL_RATIO = 2
const NUMBERS = 20
const VEIL = 0.5
const SPARKS_FLOATING = 70
const SPARKS_IN_BURST = 60
const IGNITE_SECONDS = 0.9
const LAPS_PER_SECOND = 0.2
const LONG_AGO_SECONDS = 9
const FAR_AWAY_PX = 9999

const BLEND = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
}

const follow = (from, to, speed, seconds) =>
  to + (from - to) * Math.exp(-speed * seconds)

export const createGlow = async (device, canvas, button) => {
  const context = canvas.getContext('webgpu')
  if (!context) throw new Error('no-webgpu')
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'premultiplied' })

  const module = device.createShaderModule({ label: 'glow', code: GLOW })
  const group = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: {},
      },
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [group] })
  const createPipeline = (name, topology) =>
    device.createRenderPipelineAsync({
      label: `glow ${name}`,
      layout,
      vertex: { module, entryPoint: `${name}Vertex` },
      fragment: {
        module,
        entryPoint: `${name}Fragment`,
        targets: [{ format, blend: BLEND }],
      },
      primitive: { topology },
    })
  const [aura, spark] = await Promise.all([
    createPipeline('aura', 'triangle-list'),
    createPipeline('spark', 'triangle-strip'),
  ])

  const numbers = new Float32Array(NUMBERS)
  const uniforms = device.createBuffer({
    size: numbers.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const bindings = device.createBindGroup({
    layout: group,
    entries: [{ binding: 0, resource: { buffer: uniforms } }],
  })

  const pointer = { x: FAR_AWAY_PX, y: FAR_AWAY_PX }
  let isPointed = false
  let isFocused = false
  let isPressed = false
  let isLit = false
  let time = 0
  let run = 0
  let rise = 0
  let power = 0
  let hover = 0
  let press = 0
  let burstSeconds = LONG_AGO_SECONDS
  let strength = 0
  let veil = VEIL

  const size = { width: 0, height: 0, scale: 1 }
  const measure = () => {
    size.scale = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO)
    size.width = button.offsetWidth / 2
    size.height = button.offsetHeight / 2
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * size.scale))
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * size.scale))
  }
  const sizeObserver = new ResizeObserver(measure)
  sizeObserver.observe(canvas)
  measure()

  const startBurst = force => {
    burstSeconds = 0
    strength = force
  }

  const update = (seconds, isCalm) => {
    const isWarm = isPointed || isFocused
    hover = follow(hover, isWarm ? 1 : 0, isWarm ? 9 : 4, seconds)
    press = follow(press, isPressed ? 1 : 0, 16, seconds)
    if (isLit) power = Math.min(1, power + seconds / IGNITE_SECONDS)
    burstSeconds += seconds
    if (isCalm) return
    time += seconds
    run += seconds * LAPS_PER_SECOND * (1 + 1.3 * hover)
    rise += seconds * (1 + 0.7 * hover)
  }

  const draw = (seconds, isCalm) => {
    update(seconds, isCalm)
    numbers.set([
      canvas.width,
      canvas.height,
      size.width,
      size.height,
      pointer.x,
      pointer.y,
      size.scale,
      time,
      run % 1,
      rise,
      power * power * (3 - 2 * power),
      hover,
      press,
      burstSeconds,
      isCalm ? 0 : strength,
      isCalm ? 1 : 0,
      veil,
    ])
    device.queue.writeBuffer(uniforms, 0, numbers)

    const commands = device.createCommandEncoder({ label: 'glow' })
    const pass = commands.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.setBindGroup(0, bindings)
    pass.setPipeline(aura)
    pass.draw(3)
    pass.setPipeline(spark)
    pass.draw(4, SPARKS_FLOATING + SPARKS_IN_BURST)
    pass.end()
    device.queue.submit([commands.finish()])
  }

  return {
    draw,
    ignite: () => {
      isLit = true
      veil = VEIL
      startBurst(0.8)
    },
    leaveWithBurst: () => {
      veil = 1
      startBurst(1.4)
    },
    point: (x, y) => {
      const box = button.getBoundingClientRect()
      isPointed = true
      pointer.x = x - box.x - box.width / 2
      pointer.y = y - box.y - box.height / 2
    },
    leave: () => {
      isPointed = false
      isPressed = false
    },
    focus: isOn => {
      isFocused = isOn
    },
    press: isOn => {
      isPressed = isOn
    },
    destroy: () => {
      sizeObserver.disconnect()
      uniforms.destroy()
      context.unconfigure()
    },
  }
}
