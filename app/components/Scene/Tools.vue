<script setup lang="ts">
type Props = {
  isShown: boolean
  isMuted: boolean
  isDrawing: boolean
  canDraw: boolean
  canRestart: boolean
}

defineProps<Props>()
defineEmits<{ toggleSound: []; toggleDrawing: []; restart: [] }>()

const hasFullscreen = shallowRef(false)

onMounted(() => {
  hasFullscreen.value = document.fullscreenEnabled
})

const toggleFullscreen = () => {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()
  change.catch(() => {})
}
</script>

<template>
  <nav
    class="scene-tools"
    :class="{ 'is-hidden': !isShown }"
    aria-label="Controls"
  >
    <LoFiButton
      v-if="canDraw"
      class="scene-tools__button"
      :aria-pressed="isDrawing"
      @click="$emit('toggleDrawing')"
    >
      Draw
    </LoFiButton>
    <LoFiButton
      v-if="canRestart"
      class="scene-tools__button"
      @click="$emit('restart')"
    >
      Start over
    </LoFiButton>
    <LoFiButton
      class="scene-tools__button scene-tools__button--icon"
      :class="{ 'is-muted': isMuted }"
      :aria-pressed="!isMuted"
      aria-label="Sound"
      @click="$emit('toggleSound')"
    >
      <svg class="scene-tools__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5v5h3.6L12 18.5v-13L7.6 9.5z" />
        <path
          class="scene-tools__line"
          d="M15.2 9a4.2 4.2 0 0 1 0 6M17.7 6.5a7.8 7.8 0 0 1 0 11"
        />
      </svg>
    </LoFiButton>
    <LoFiButton
      v-if="hasFullscreen"
      class="scene-tools__button scene-tools__button--icon"
      aria-label="Full screen"
      @click="toggleFullscreen"
    >
      <svg class="scene-tools__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          class="scene-tools__line"
          d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"
        />
      </svg>
    </LoFiButton>
  </nav>
</template>

<style lang="scss" scoped>
.scene-tools {
  position: fixed;
  top: max(rem(16), env(safe-area-inset-top));
  right: max(rem(16), env(safe-area-inset-right));
  display: flex;
  align-items: center;
  gap: rem(6);
  transition: opacity 1s;

  &.is-hidden:not(:has(:focus-visible)) {
    opacity: 0;
  }
}

.scene-tools__button {
  min-width: rem(44);
  height: rem(44);
  padding: 0 rem(14);
  border-radius: rem(22);
  background: var(--tool);
  color: var(--foreground);
  -webkit-tap-highlight-color: transparent;
  transition: background 0.25s;

  @media (hover: hover) {
    &:hover {
      background: var(--tool-active);
    }
  }

  &:not(.scene-tools__button--icon)[aria-pressed='true'] {
    background: var(--primary);
    color: var(--text-on-fill);

    @media (forced-colors: active) {
      background: Highlight;
      color: HighlightText;
    }
  }
}

.scene-tools__button--icon {
  padding: rem(10);
}

.scene-tools__icon {
  width: rem(24);
  height: rem(24);
  fill: currentcolor;
}

.scene-tools__line {
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.is-muted .scene-tools__line {
  opacity: 0.18;
}
</style>
