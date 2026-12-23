<script lang="ts" setup>
const isVisible = ref(false)

const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

useEventListener('keydown', event => {
  const isShortcut = event.metaKey || event.ctrlKey || event.altKey
  if (event.code !== 'KeyG' || isShortcut || isTyping(event)) return
  isVisible.value = !isVisible.value
})
</script>

<template>
  <div v-if="isVisible" class="app-grid container grid" aria-hidden="true">
    <div v-for="n in 12" :key="n" class="app-grid__col"></div>
  </div>
</template>

<style lang="scss" scoped>
.app-grid {
  @include coverdiv(fixed);
  z-index: 10000;
  pointer-events: none;
}

.app-grid__col {
  height: 100%;
  background-color: color-mix(in srgb, var(--primary) 10%, transparent);

  @media (max-width: $br4) {
    &:nth-child(n + 5) {
      display: none;
    }
  }
}
</style>
