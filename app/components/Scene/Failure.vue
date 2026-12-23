<script setup lang="ts">
defineProps<{ text: string }>()
</script>

<template>
  <section class="scene-failure" role="alert">
    <h1 class="scene-failure__title">The swallow could not get here</h1>
    <p class="scene-failure__text">{{ text }}</p>
  </section>
</template>

<style lang="scss" scoped>
.scene-failure {
  position: fixed;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: start;
  gap: rem(16);
  padding: max(8vw, rem(24));
  background: var(--sky);
}

.scene-failure__title {
  max-width: 12em;
  font-family: 'Bona Nova', Georgia, serif;
  font-size: clamp(rem(34), 6vw, rem(60));
  font-weight: 700;
  line-height: 1;
}

.scene-failure__text {
  max-width: 34em;
}
</style>
