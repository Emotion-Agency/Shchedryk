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
  device: GPUDevice | null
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
    <div class="scene-title__body">
      <h1 class="scene-title__name">Shchedryk</h1>
      <p class="scene-title__story">
        The world knows this Ukrainian carol as Carol of the Bells. Tonight its
        village has fallen asleep before midnight. Fly the swallow from house to
        house, wake the lights and the voices, and bring in the New Year.
      </p>
      <LoFiButton
        class="scene-title__start"
        :class="{ 'is-loading': isLoading }"
        :disabled="!isReady"
        @click="$emit('start')"
      >
        <SceneGlow :device :is-shown :is-ready />
        <span class="scene-title__label">
          {{ isLoading ? loadingText : 'Fly' }}
        </span>
        <span v-if="isLoading" class="scene-title__track">
          <span class="scene-title__bar" :style="barStyle"></span>
        </span>
      </LoFiButton>
    </div>
    <p class="scene-title__line">{{ line }}</p>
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
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0 rem(24);
  pointer-events: none;
  text-align: center;

  &.is-gone {
    visibility: hidden;
    transition: visibility 0s 1s;
  }
}

.scene-title__body,
.scene-title__line,
.scene-title__keys {
  transition:
    opacity 0.9s ease,
    transform 1.2s cubic-bezier(0.3, 0, 0.2, 1);
}

.is-gone .scene-title__body,
.is-gone .scene-title__line,
.is-gone .scene-title__keys {
  opacity: 0;
  transform: translateY(rem(-26));
}

.scene-title__body {
  display: grid;
  justify-items: center;
}

.scene-title__name {
  color: var(--candle);
  font-family: 'Bona Nova', Georgia, serif;
  font-size: clamp(rem(56), min(vw(270), 18svh), rem(120));
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1;
  text-shadow: 0 0 rem(60) var(--candle-glow);
}

.scene-title__story {
  position: relative;
  z-index: 1;
  max-width: rem(538);
  margin-top: rem(20);
  line-height: 1.2;

  @media (max-width: $br3) {
    text-wrap: balance;
  }

  @media (max-height: 480px) {
    margin-top: rem(12);
  }
}

.scene-title__start {
  position: relative;
  min-width: rem(120);
  height: rem(54);
  margin-top: rem(28);
  padding: 0 rem(30);
  border-radius: rem(27);
  background: var(--button);
  box-shadow: 0 rem(4) rem(24) var(--button-light);
  color: var(--text-on-fill);
  font-weight: 500;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
  transition:
    background 0.6s,
    box-shadow 0.6s,
    color 0.3s,
    scale 0.5s $easing;

  @media (hover: hover) {
    &:hover:enabled {
      background: var(--button-active);
      scale: 1.05;
    }
  }

  &:active:enabled {
    scale: 0.96;
    transition-duration: 0.6s, 0.6s, 0.3s, 0.12s;
  }

  &:disabled {
    cursor: default;
  }

  &.is-loading {
    background: var(--button-idle);
    box-shadow: none;
    color: var(--foreground);
  }

  @media (max-height: 480px) {
    margin-top: rem(16);
  }
}

.scene-title__label {
  position: relative;
}

.scene-title__track {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
}

.scene-title__bar {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: rem(3);
  background: var(--button);
  transform-origin: left;
  transition-property: transform;
  transition-timing-function: cubic-bezier(0.2, 0.6, 0.4, 1);
}

.scene-title__line {
  position: absolute;
  top: max(rem(16), env(safe-area-inset-top));
  left: max(rem(16), env(safe-area-inset-left));
  display: flex;
  align-items: center;
  max-width: calc(100% - rem(140));
  height: rem(44);
  color: var(--foreground-muted);
  font-size: rem(12);
  line-height: 1;
  text-align: left;
}

.scene-title__keys {
  position: absolute;
  bottom: calc(rem(20) + env(safe-area-inset-bottom));
  display: grid;
  justify-items: center;
  gap: rem(10);
  color: var(--foreground-muted);
  font-size: rem(15);

  @media (max-height: 480px) {
    grid-auto-flow: column;
    gap: rem(26);
  }

  @media (pointer: coarse) {
    display: none;
  }
}
</style>
