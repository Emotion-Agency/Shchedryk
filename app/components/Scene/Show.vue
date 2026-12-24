<script setup lang="ts">
import { SCENE_FRAME } from '~/scene/sceneFrame'

const canvas = useTemplateRef('canvas')
const signpost = useTemplateRef('signpost')

const {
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
  onFrame,
  start,
  restart,
  toggleSound,
  toggleDrawing,
} = useShow(canvas, sign => signpost.value?.draw(sign))

provide(SCENE_FRAME, onFrame)

const isTitle = computed(() => ['boot', 'title'].includes(phase.value))
const isFlying = computed(() => ['flight', 'calling'].includes(phase.value))
const isFree = computed(() => phase.value === 'free')
const canDraw = computed(
  () => isTouch.value && (isFlying.value || isFree.value)
)
</script>

<template>
  <div class="scene-show">
    <canvas
      ref="canvas"
      class="scene-show__canvas"
      :class="{ 'is-drawn': phase !== 'boot', 'is-still': isStill }"
      tabindex="0"
      aria-label="A winter village at night. Fly the swallow with the arrow keys or WASD. Space draws on the snow."
    ></canvas>

    <template v-if="!failure">
      <SceneTitle
        :is-shown="isTitle"
        :is-ready="phase === 'title' && !isStarting"
        :is-loading="phase === 'boot'"
        :loading-text
        :progress
        :line
        :device
        @start="start"
      />
      <SceneTools
        :is-shown="!isStill"
        :is-muted
        :is-drawing
        :can-draw
        :can-restart="isFree"
        @toggle-sound="toggleSound"
        @toggle-drawing="toggleDrawing"
        @restart="restart"
      />
    </template>

    <SceneHint :hint :is-shown="isHintShown" />
    <SceneSignpost ref="signpost" />
    <SceneVoices :voices :awake :next :is-shown="isFlying" />
    <SceneCountdown :text="countdown" />
    <SceneFailure v-if="failure" :text="failure" />
  </div>
</template>

<style lang="scss" scoped>
.scene-show {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--sky);
  line-height: 1.5;
}

.scene-show__canvas {
  display: block;
  width: 100%;
  height: 100%;
  outline: none;
  opacity: 0;
  touch-action: none;
  transition: opacity 2.4s ease;

  &.is-drawn {
    opacity: 1;
  }

  &.is-still {
    cursor: none;
  }
}
</style>
