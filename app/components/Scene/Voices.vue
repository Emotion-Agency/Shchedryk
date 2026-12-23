<script setup lang="ts">
import { VOICES } from '~/scene/voices'

type Props = {
  voices: string[]
  awake: number[]
  next: number
  isShown: boolean
}

defineProps<Props>()

const BELL =
  'M13 5c5.5 0 7 4.5 7 10 0 7 1.5 10 4 12H2c2.5-2 4-5 4-12C6 9.5 7.5 5 13 5z'
const BELL_DETAILS = 'M13 5V2M10 30a3 3 0 0 0 6 0'
const WINDOW = 'M3 34V14C3 7 7.5 2 13 2s10 5 10 12v20z'
const WINDOW_DETAILS = 'M13 2v32M3 16h20M3 25h20'
</script>

<template>
  <ol
    class="scene-voices"
    :class="{ 'is-shown': isShown }"
    aria-label="Voices of the village"
  >
    <li
      v-for="(voice, index) in voices"
      :key="voice"
      class="scene-voices__voice"
      :class="{ 'is-awake': awake.includes(index), 'is-next': index === next }"
    >
      <svg class="scene-voices__pane" viewBox="0 0 26 36" aria-hidden="true">
        <path :d="voice === 'bells' ? BELL : WINDOW" />
      </svg>
      <svg class="scene-voices__frame" viewBox="0 0 26 36" aria-hidden="true">
        <path :d="voice === 'bells' ? BELL : WINDOW" />
        <path :d="voice === 'bells' ? BELL_DETAILS : WINDOW_DETAILS" />
      </svg>
      <span class="visually-hidden">
        {{ VOICES[voice]?.name }}:
        {{ awake.includes(index) ? 'playing' : 'still asleep' }}
      </span>
    </li>
  </ol>
</template>

<style lang="scss" scoped>
@keyframes ask {
  50% {
    opacity: 0.35;
  }
}

@keyframes hold {
  from,
  to {
    color: var(--primary);
  }
}

.scene-voices {
  position: fixed;
  bottom: calc(rem(26) + env(safe-area-inset-bottom));
  left: 50%;
  display: flex;
  gap: clamp(rem(8), vw(23), rem(16));
  opacity: 0;
  pointer-events: none;
  transition: opacity 1.2s;
  translate: -50% 0;

  &.is-shown {
    opacity: 1;
  }

  @media (max-height: 480px) {
    bottom: calc(rem(14) + env(safe-area-inset-bottom));
  }
}

.scene-voices__voice {
  position: relative;
  width: rem(26);
  height: rem(36);
  color: var(--window-edge);
  transition:
    color 1.4s,
    filter 1.4s;

  &.is-awake {
    color: var(--window-frame);
    filter: drop-shadow(0 0 rem(9) var(--window-glow));
  }

  &.is-next:not(.is-awake) {
    animation: hold 1s paused;
    color: var(--primary);

    @media (prefers-reduced-motion: reduce) {
      animation: none;
    }
  }

  @media (max-width: $br3) {
    width: rem(22);
    height: rem(31);
  }

  @media (max-height: 480px) {
    width: rem(22);
    height: rem(31);
  }
}

.scene-voices__pane,
.scene-voices__frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.scene-voices__pane {
  fill: var(--window);
  transition: fill 1.4s;
}

.is-awake .scene-voices__pane {
  fill: var(--primary);
}

.scene-voices__frame {
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.7;
  stroke-linejoin: round;
}

.is-next:not(.is-awake) .scene-voices__frame {
  animation: ask 1.8s ease-in-out infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
}
</style>
