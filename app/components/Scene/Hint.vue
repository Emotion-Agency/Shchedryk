<script setup lang="ts">
import type { Hint } from '~/scene/hints'

defineProps<{ hint: Hint | null; isShown: boolean }>()
</script>

<template>
  <p class="scene-hint" :class="{ 'is-shown': isShown }" role="status">
    <template v-if="hint">
      {{ hint.text }}
      <span
        v-if="hint.keys"
        :class="{ 'scene-hint__keys': hint.keys.length > 1 }"
      >
        <SceneKey v-for="key in hint.keys" :key>{{ key }}</SceneKey>
      </span>
      {{ hint.ending }}
    </template>
  </p>
</template>

<style lang="scss" scoped>
.scene-hint {
  position: fixed;
  bottom: calc(rem(92) + env(safe-area-inset-bottom));
  left: 50%;
  width: max-content;
  max-width: min(92vw, 34em);
  font-size: rem(18);
  opacity: 0;
  pointer-events: none;
  text-align: center;
  text-shadow:
    0 1px rem(3) var(--shade),
    0 0 rem(22) var(--shade);
  text-wrap: balance;
  transition: opacity 0.8s;
  translate: -50% 0;

  &.is-shown {
    opacity: 1;
  }

  @media (max-width: $br3) {
    font-size: rem(16);
  }

  @media (max-height: 480px) {
    bottom: calc(rem(66) + env(safe-area-inset-bottom));
    font-size: rem(16);
  }
}

.scene-hint__keys {
  margin: 0 rem(4);
  white-space: nowrap;
}
</style>
