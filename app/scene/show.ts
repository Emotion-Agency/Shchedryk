import { projectPoint, type ScreenPoint } from './signpost'
import { TREE } from './voices'
import { createAudio } from './engine/audio.js'
import SoundWorker from './engine/audio.js?worker'
import Compiler from './engine/compile.worker.js?worker'
import { createBeacons } from './engine/beacons.js'
import { addChurch, createCarolers } from './engine/church.js'
import { createDeform } from './engine/deform.js'
import { createDirector } from './engine/director.js'
import { createFireworks } from './engine/fireworks.js'
import { newState } from './engine/frame.js'
import { createGPU } from './engine/gpu.js'
import { addHuts } from './engine/huts.js'
import { createInput } from './engine/input.js'
import { createRenderer } from './engine/renderer.js'
import { createSky } from './engine/sky.js'
import { createSnowfall } from './engine/snowfall.js'
import { createFlight, createSwallow } from './engine/swallow.js'
import { addForest, addGreatTree } from './engine/trees.js'
import { HUTS } from './engine/world.js'

export type Progress = { share: number; seconds: number; text?: string }

export type Sign = {
  point: ScreenPoint
  index: number
  voice: string
  metres: number
}

type Options = {
  canvas: HTMLCanvasElement
  isTouch: boolean
  isCalm: boolean
  quality: number
  onProgress: (progress: Progress) => void
}

type Position = [number, number, number]

const PHONE_SCREEN_PX = 500
const MAX_PIXELS = 1.7e6
const MAX_PIXELS_ON_PHONE = 1.3e6
const MAX_PIXEL_RATIO = 2
const SHARE_AFTER_STEP = [0.66, 0.68, 0.7, 0.74, 0.76, 0.78, 0.8, 0.94, 1]
const FIRST_STEP_SECONDS = 3
const STEP_SECONDS = 0.5
const WARM_UP_FRAMES = 20
const FRAMES_PER_BREAK = 5
const ROOF_METRES = 6.2
const PAN_METRES = 70

const yieldToPage = () => new Promise(resolve => setTimeout(resolve, 0))

const createSteps = (onProgress: Options['onProgress']) => {
  let done = 0
  return async (text?: string) => {
    const share = SHARE_AFTER_STEP[done] ?? 1
    const seconds = done === 0 ? FIRST_STEP_SECONDS : STEP_SECONDS
    done++
    onProgress({ share, seconds, text })
    await yieldToPage()
  }
}

export const createShow = async ({
  canvas,
  isTouch,
  isCalm,
  quality: firstQuality,
  onProgress,
}: Options) => {
  const step = createSteps(onProgress)
  const gpu = await createGPU(() => new Compiler())
  const isPhone =
    isTouch || Math.min(screen.width, screen.height) < PHONE_SCREEN_PX
  const ctx = Object.assign(gpu, { light: isPhone })

  const modules = Promise.all([
    createDeform(ctx),
    createSky(ctx),
    createSwallow(ctx),
    createSnowfall(
      ctx,
      isPhone ? { flakes: 60000, dust: 10000 } : { flakes: 130000 }
    ),
    createFireworks(ctx),
    createBeacons(ctx),
  ])
  modules.catch(() => {})
  await step('Growing the forest')

  const renderer = await createRenderer(ctx, canvas)
  const state = newState()
  renderer.lastState = state
  await step()

  const { scene } = renderer
  addForest(scene, { density: isPhone ? 0.6 : 1 })
  await step('Building the houses')
  const huts = addHuts(scene)
  await step()
  const church = addChurch(scene)
  const carolers = createCarolers(scene)
  await step('Trimming the tree')
  const tree = addGreatTree(scene)
  await step('Freezing the lake')

  const worldReady = renderer.bake()
  const [deform, sky, swallow, snow, fireworks, beacons] = await modules
  renderer.setMap('deform', deform.map)
  await step('Calling the swallow')

  const drawn = [deform, sky, beacons, swallow, snow, fireworks]
  drawn.forEach(module => renderer.add(module))
  snow.setChimneys(huts.chimneys)

  const listening = new AbortController()
  const audio = createAudio(() => new SoundWorker())
  const flight = createFlight()
  const input = createInput(canvas, { signal: listening.signal })

  const metresTo = ([x, y, z]: Position) =>
    Math.hypot(x - state.eye[0], y - state.eye[1], z - state.eye[2])

  fireworks.onLaunch = (_kind: string, position: Position) => {
    const [x, , z] = position
    const metres = metresTo([x, state.eye[1], z])
    audio.firework('launch', metres, x / PAN_METRES)
  }
  fireworks.onBurst = (kind: string, position: Position) => {
    const metres = metresTo(position)
    const pan = position[0] / PAN_METRES
    audio.firework('burst', metres, pan)
    if (kind === 'crackle' || kind === 'willow') {
      audio.firework(kind, metres, pan)
    }
  }

  const director = createDirector({
    state,
    input,
    flight,
    snow,
    fireworks,
    sky,
    deform,
    church,
    carolers,
    audio,
    treeTop: tree.top,
    lamps: [...huts.lamps, church.lamp],
    post: renderer.post,
    calm: isCalm,
    roofs: [
      ...HUTS.map(({ x, y, z }) => [x, y + ROOF_METRES, z]),
      church.crossTop,
    ],
  })

  const maxPixels = isPhone ? MAX_PIXELS_ON_PHONE : MAX_PIXELS
  let quality = firstQuality
  let isResized = true

  const resize = () => {
    const width = Math.max(64, canvas.clientWidth || innerWidth)
    const height = Math.max(64, canvas.clientHeight || innerHeight)
    const ratio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO) * quality
    const ratioWithinBudget = Math.sqrt(
      (maxPixels * quality * quality) / (width * height)
    )
    const scale = Math.min(ratio, ratioWithinBudget)
    canvas.width = Math.max(2, Math.round(width * scale))
    canvas.height = Math.max(2, Math.round(height * scale))
    renderer.resize(canvas.width, canvas.height)
    director.setAspect(width / height)
    isResized = false
  }

  const sizeObserver = new ResizeObserver(() => {
    isResized = true
  })
  sizeObserver.observe(canvas)

  const setQuality = (next: number) => {
    quality = next
    isResized = true
  }

  const frame = (deltaSeconds: number) => {
    if (isResized) resize()
    director.update(deltaSeconds)
    renderer.modules.forEach(module => module.update?.(state, deltaSeconds))
    renderer.frame(state)
  }

  const nextSign = (): Sign | null => {
    const { next } = director
    if (!next || !renderer.viewProj) return null
    const { index, pos } = next
    const [x, , z] = state.bird.pos
    return {
      point: projectPoint(renderer.viewProj, pos),
      index,
      voice: director.voices[index] ?? TREE,
      metres: Math.hypot(x - pos[0], z - pos[2]),
    }
  }

  const prepareSound = async () => {
    await audio.prepare()
  }

  const warmUp = async () => {
    await worldReady
    for (let i = 1; i <= WARM_UP_FRAMES; i++) {
      frame(1 / 30)
      if (i % FRAMES_PER_BREAK) continue
      await ctx.device.queue.onSubmittedWorkDone()
      await yieldToPage()
    }
    ctx.stopCompilers()
    await step()
    prepareSound().catch(() => {})
  }

  const destroy = () => {
    listening.abort()
    sizeObserver.disconnect()
    audio.close()
    ctx.device.destroy()
  }

  return {
    ctx,
    renderer,
    state,
    director,
    input,
    audio,
    fireworks,
    frame,
    nextSign,
    setQuality,
    warmUp,
    destroy,
  }
}

export type Show = Awaited<ReturnType<typeof createShow>>
