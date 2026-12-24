import { createBacklog } from '~/scene/backlog'
import { type Hint, hintsFor } from '~/scene/hints'
import { createSharpness } from '~/scene/sharpness'
import type { Progress, Show, Sign } from '~/scene/show'
import { VOICES } from '~/scene/voices'

export type Phase =
  'boot' | 'title' | 'flight' | 'calling' | 'perch' | 'finale' | 'free'

type AwakeEvent = { index: number; count: number; total: number; name: string }

const MIN_FRAME_MS = 10.5
const MAX_FRAME_MS = 250
const PAUSED_FRAME_MS = 200
const LONGEST_STEP_SECONDS = 1 / 20
const LEAD_DELAY_MS = 1400
const FREE_PLAY_QUIET_SECONDS = 12
const LONG_AGO_MS = -1e9
const UNTIL_NEXT = Number.POSITIVE_INFINITY
const REMINDER_SECONDS = 9

const FAILURE = {
  file: 'The scene did not load. Reload the page.',
  start: 'Something went wrong while loading. Try reloading the page.',
  lost: 'The graphics card stopped drawing. Reload the page and the swallow will come back.',
  noGpu:
    'This scene is drawn with WebGPU, and your browser has not turned it on. On a phone it needs iOS 26 or a recent Chrome for Android. On a computer open it in Chrome or Edge 113+, Safari 26+ or Firefox 141+ with hardware acceleration on.',
}

const isWithoutGpu = (error: unknown) =>
  error instanceof Error && /no-webgpu|no-adapter/.test(error.message)

export const useShow = (
  canvas: Readonly<Ref<HTMLCanvasElement | null>>,
  onSign: (sign: Sign | null) => void
) => {
  const route = useRoute()
  const phase = shallowRef<Phase>('boot')
  const progress = shallowRef<Progress>({ share: 0, seconds: 0 })
  const loadingText = shallowRef('Snow is falling')
  const failure = shallowRef('')
  const voices = shallowRef<string[]>([])
  const awake = shallowRef<number[]>([])
  const next = shallowRef(-1)
  const isTouch = shallowRef(false)
  const isMuted = shallowRef(false)
  const isDrawing = shallowRef(false)
  const isStarting = shallowRef(false)
  const device = shallowRef<GPUDevice | null>(null)

  const { hint, isHintShown, showHint, hideHint } = useHint()
  const { isQuiet, wake, rest } = useStillness()
  const isStill = computed(() => isQuiet.value && phase.value !== 'title')
  const sharpness = createSharpness()
  const backlog = createBacklog()
  const nextFrame = createEventHook<number>()

  let show: Show | null = null
  let isRunning = false
  let hasLeft = false
  let isDrawHintDone = false
  let lastFrameMs = 0
  let hints: Record<'lead' | 'draw' | 'fireworks' | 'tree' | 'oneLeft', Hint> =
    hintsFor(false)

  const fail = (text: string) => {
    isRunning = false
    failure.value = text
  }

  const { line, countdown } = useNewYear({
    isCounting: () => Boolean(show) && show?.director.phase !== 'title',
    onSecond: () => {
      show?.audio.clock()
      hideHint()
    },
    onMidnight: () => show?.director.midnight(),
  })

  const say = (next: Hint, seconds?: number) => {
    if (!countdown.value) showHint(next, seconds)
  }

  const onPhase = (now: Phase) => {
    phase.value = now
    if (now === 'flight') {
      setTimeout(() => {
        const isLost = phase.value === 'flight' && !awake.value.length
        if (isLost) say(hints.lead, UNTIL_NEXT)
      }, LEAD_DELAY_MS)
    }
    if (now === 'calling') say(hints.tree, UNTIL_NEXT)
    if (now === 'perch' || now === 'finale') hideHint()
    if (now === 'free') {
      say(hints.fireworks, 14)
      wake(FREE_PLAY_QUIET_SECONDS)
    }
  }

  const remind = () => {
    if (isHintShown.value) return
    if (phase.value === 'calling') say(hints.tree, UNTIL_NEXT)
    if (phase.value === 'free') say(hints.fireworks, REMINDER_SECONDS)
    if (phase.value !== 'flight') return
    const isLastOne = voices.value.length - awake.value.length === 1
    say(isLastOne ? hints.oneLeft : hints.lead, REMINDER_SECONDS)
  }

  const { isAway } = usePresence(() => {
    if (show) show.input.lastMove = performance.now()
    wake()
    remind()
  })

  watch(isAway, now => {
    if (show) show.input.away = now
  })

  const onAwake = ({ index, count, total, name }: AwakeEvent) => {
    awake.value = [...awake.value, index]
    if (count === total) return
    if (count === 2 && !isDrawHintDone) {
      isDrawHintDone = true
      say(hints.draw, 9)
      return
    }
    const greeting = VOICES[name]?.greeting
    if (count === 1 && greeting) say({ text: greeting }, 5)
    else if (total - count === 1) say(hints.oneLeft, 8)
  }

  const listenTo = ({ director, audio, ctx }: Show) => {
    director.on('phase', onPhase)
    director.on('awake', onAwake)
    director.on('drew', () => {
      isDrawHintDone = true
    })
    ctx.device.lost.then(() => {
      if (hasLeft) return
      audio.setMuted(true)
      fail(FAILURE.lost)
    })
  }

  const frame = (deltaSeconds: number, nowMs: number) => {
    if (!show) return
    rest(deltaSeconds)
    nextFrame.trigger(deltaSeconds)
    show.frame(deltaSeconds)
    backlog.add(show.ctx.device.queue.onSubmittedWorkDone(), nowMs)
    const sign = show.nextSign()
    if (sign) next.value = sign.index
    onSign(sign)
  }

  const fixedQuality = () => {
    const quality = Number(route.query.q)
    return route.query.q && Number.isFinite(quality) ? quality : null
  }

  const adapt = (frameMs: number) => {
    if (fixedQuality() !== null) return
    if (sharpness.measure(frameMs)) show?.setQuality(sharpness.quality)
  }

  useTick(seconds => {
    if (!isRunning) return
    const nowMs = seconds * 1000
    lastFrameMs ||= nowMs
    const passedMs = nowMs - lastFrameMs
    if (passedMs < MIN_FRAME_MS || backlog.mustWait(nowMs)) return
    lastFrameMs = nowMs
    if (passedMs < PAUSED_FRAME_MS) adapt(passedMs)
    const deltaMs = Math.min(passedMs, MAX_FRAME_MS)
    frame(Math.min(deltaMs / 1000, LONGEST_STEP_SECONDS), nowMs)
  })

  const load = async (element: HTMLCanvasElement) => {
    const scene = await import('~/scene/show').catch(() => null)
    if (!scene) return fail(FAILURE.file)

    show = await scene.createShow({
      canvas: element,
      isTouch: isTouch.value,
      isCalm: matchMedia('(prefers-reduced-motion: reduce)').matches,
      quality: fixedQuality() ?? 1,
      onProgress: step => {
        progress.value = step
        if (step.text) loadingText.value = step.text
      },
    })
    if (hasLeft) return show.destroy()

    voices.value = show.director.voices
    listenTo(show)
    device.value = show.ctx.device
    await show.warmUp()
    if (hasLeft || failure.value) return
    phase.value = 'title'
    isRunning = true
    if (import.meta.dev) Object.assign(window, { shchedryk: show })
  }

  onMounted(async () => {
    isTouch.value = matchMedia('(pointer: coarse)').matches
    hints = hintsFor(isTouch.value)
    if (!canvas.value) return
    try {
      await load(canvas.value)
    } catch (error) {
      console.error(error)
      fail(isWithoutGpu(error) ? FAILURE.noGpu : FAILURE.start)
    }
  })

  onBeforeUnmount(() => {
    hasLeft = true
    isRunning = false
    show?.destroy()
  })

  const focusCanvas = () => canvas.value?.focus({ preventScroll: true })

  const start = async () => {
    if (!show || phase.value !== 'title' || isStarting.value) return
    isStarting.value = true
    await show.audio
      .start()
      .catch((error: unknown) => console.warn('No sound', error))
    show.input.lastMove = LONG_AGO_MS
    show.director.start()
    focusCanvas()
  }

  const restart = () => {
    awake.value = []
    hideHint()
    show?.director.reset()
    focusCanvas()
  }

  const toggleSound = () => {
    if (!show) return
    isMuted.value = !isMuted.value
    show.audio.setMuted(isMuted.value)
  }

  const toggleDrawing = () => {
    if (!show) return
    isDrawing.value = !isDrawing.value
    show.input.touchDraw = isDrawing.value
  }

  useEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
    const isOnButton =
      event.target instanceof Element && event.target.closest('button')
    const isStart = event.code === 'Enter' || event.code === 'Space'
    if (phase.value === 'title' && isStart && !isOnButton) {
      event.preventDefault()
      start()
      return
    }
    if (event.code === 'KeyM') toggleSound()
    if (event.code === 'KeyF') show?.director.fire()
  })

  watch(useDocumentVisibility(), visibility => {
    if (visibility === 'hidden') show?.audio.suspend()
    else show?.audio.resume()
  })

  return {
    phase,
    progress,
    loadingText,
    failure,
    line,
    countdown,
    voices,
    awake,
    next,
    hint,
    isHintShown,
    isTouch,
    isStill,
    isMuted,
    isDrawing,
    isStarting,
    device,
    onFrame: nextFrame.on,
    start,
    restart,
    toggleSound,
    toggleDrawing,
  }
}
