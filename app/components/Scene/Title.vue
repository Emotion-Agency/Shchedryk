<script setup lang="ts">
import { ARROWS } from '~/scene/hints'
import type { Progress } from '~/scene/show'

type Props = {
  isShown: boolean
  isReady: boolean
  isLoading: boolean
  loadingText: string
  progress: Progress
  line: string
}

const { progress } = defineProps<Props>()
defineEmits<{ start: [] }>()

const LETTERS = ['W', 'A', 'S', 'D']

const barStyle = computed(() => ({
  transform: `scaleX(${progress.share})`,
  transitionDuration: `${progress.seconds}s`,
}))
</script>

<template>
  <div class="scene-title" :class="{ 'is-gone': !isShown }">
    <h1 class="scene-title__name">Shchedryk</h1>
    <p class="scene-title__story">
      The world knows this Ukrainian carol as Carol of the Bells. Tonight its
      village has fallen asleep before midnight. Fly the swallow from house to
      house, wake the lights and the voices, and bring in the New Year.
    </p>
    <div class="scene-title__row">
      <LoFiButton
        class="scene-title__start"
        :disabled="!isReady"
        @click="$emit('start')"
      >
        {{ isLoading ? loadingText : 'Fly' }}
        <span
          v-if="isLoading"
          class="scene-title__bar"
          :style="barStyle"
        ></span>
      </LoFiButton>
      <p class="scene-title__line">{{ line }}</p>
    </div>
    <p class="scene-title__keys">
      <span>
        <SceneKey v-for="key in ARROWS" :key>{{ key }}</SceneKey> or
        <SceneKey v-for="key in LETTERS" :key>{{ key }}</SceneKey> to fly
      </span>
      <span><SceneKey>Space</SceneKey> to draw on the snow</span>
    </p>
  </div>
</template>

<style lang="scss" scoped>
.scene-title {
  position: fixed;
  top: clamp(rem(28), 11svh, rem(120));
  right: rem(24);
  left: max(6vw, rem(24), env(safe-area-inset-left));
  max-width: rem(560);
  transition:
    opacity 0.9s ease,
    transform 1.2s cubic-bezier(0.3, 0, 0.2, 1);

  &.is-gone {
    opacity: 0;
    transform: translateY(rem(-26));
    pointer-events: none;
    visibility: hidden;
    transition:
      opacity 0.9s ease,
      transform 1.2s cubic-bezier(0.3, 0, 0.2, 1),
      visibility 0s 1s;
  }

  @media (max-width: $br3) {
    top: max(7svh, rem(76));
  }

  @media (max-height: 480px) {
    top: 5svh;
    max-width: rem(640);
  }
}

.scene-title__name {
  margin-left: -0.04em;
  color: var(--candle);
  font-family: 'Bona Nova', Georgia, serif;
  font-size: clamp(rem(48), min(vw(238), 25svh), rem(176));
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  text-shadow:
    0 0 rem(60) var(--candle-glow),
    0 rem(2) rem(24) var(--shade-light);
}

.scene-title__story {
  max-width: 27em;
  margin-top: rem(18);
  font-size: clamp(rem(16), vw(22), rem(19));
  text-shadow: 0 1px rem(14) var(--shade);
  text-wrap: pretty;

  @media (max-width: $br3) {
    font-size: rem(16);
  }

  @media (max-height: 480px) {
    max-width: 38em;
    margin-top: rem(10);
    font-size: rem(16);
  }
}

.scene-title__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: rem(14) rem(22);
  margin-top: rem(26);

  @media (max-height: 480px) {
    margin-top: rem(14);
  }
}

.scene-title__start {
  position: relative;
  overflow: hidden;
  min-height: rem(54);
  padding: 0 rem(30);
  border-radius: rem(27);
  background: var(--primary);
  color: var(--text-on-fill);
  font-size: rem(18);
  font-weight: 500;
  -webkit-tap-highlight-color: transparent;
  transition:
    background 0.3s,
    color 0.3s,
    transform 0.2s;

  @media (hover: hover) {
    &:hover {
      background: var(--primary-active);
    }
  }

  &:active {
    transform: scale(0.97);
  }

  &:disabled {
    background: var(--button-idle);
    color: var(--foreground);
    cursor: default;
    transform: none;
  }
}

.scene-title__bar {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: rem(3);
  background: var(--primary);
  transform-origin: left;
  transition-property: transform;
  transition-timing-function: cubic-bezier(0.2, 0.6, 0.4, 1);
}

.scene-title__line {
  color: var(--foreground-muted);
  font-size: rem(15);
  text-shadow: 0 1px rem(10) var(--shade);
}

.scene-title__keys {
  display: flex;
  flex-wrap: wrap;
  max-width: 27em;
  gap: rem(10) rem(26);
  margin-top: rem(26);
  color: var(--foreground-muted);
  font-size: rem(15);
  text-shadow: 0 1px rem(14) var(--shade);

  @media (max-height: 480px) {
    max-width: 38em;
    margin-top: rem(14);
  }

  @media (pointer: coarse) {
    display: none;
  }
}
</style>
