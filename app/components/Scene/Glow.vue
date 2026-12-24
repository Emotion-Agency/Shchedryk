<script setup lang="ts">
import type { createGlow } from '~/scene/engine/glow.js'

type Props = {
  device: GPUDevice | null
  isShown: boolean
  isReady: boolean
}

type Glow = Awaited<ReturnType<typeof createGlow>>

const FADE_SECONDS = 1.2
const LONGEST_STEP_SECONDS = 1 / 20

const { device, isShown, isReady } = defineProps<Props>()

const canvas = useTemplateRef('canvas')
const button = computed(() => canvas.value?.closest('button') ?? null)
const isCalm = useMediaQuery('(prefers-reduced-motion: reduce)')

let glow: Glow | null = null
let secondsLeft = FADE_SECONDS

watch(
  () => device,
  async now => {
    if (!now) return
    const engine = await import('~/scene/engine/glow.js')
    if (!canvas.value || !button.value) return
    const created = await engine.createGlow(now, canvas.value, button.value)
    if (!canvas.value) return created.destroy()
    glow = created
    if (isReady) glow.ignite()
  }
)

watch(
  () => isReady,
  now => (now ? glow?.ignite() : glow?.leaveWithBurst())
)

useEventListener(button, ['pointerenter', 'pointermove'], event => {
  if (event.pointerType === 'touch') return
  glow?.point(event.clientX, event.clientY)
})
useEventListener(button, 'pointerleave', () => glow?.leave())
useEventListener(button, 'pointerdown', () => glow?.press(true))
useEventListener(['pointerup', 'pointercancel'], () => glow?.press(false))
useEventListener(button, 'focus', () => {
  if (button.value?.matches(':focus-visible')) glow?.focus(true)
})
useEventListener(button, 'blur', () => glow?.focus(false))

useTick((_seconds, deltaMs) => {
  if (!glow) return
  const deltaSeconds = Math.min(deltaMs / 1000, LONGEST_STEP_SECONDS)
  secondsLeft = isShown ? FADE_SECONDS : secondsLeft - deltaSeconds
  if (secondsLeft > 0) return glow.draw(deltaSeconds, isCalm.value)
  glow.destroy()
  glow = null
})

onBeforeUnmount(() => glow?.destroy())
</script>

<template>
  <canvas ref="canvas" class="scene-glow" aria-hidden="true"></canvas>
</template>

<style lang="scss" scoped>
.scene-glow {
  position: absolute;
  top: rem(-190);
  left: rem(-190);
  width: calc(100% + rem(380));
  max-width: none;
  height: calc(100% + rem(380));
  pointer-events: none;
}
</style>
