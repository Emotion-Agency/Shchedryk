<script setup lang="ts">
defineProps<{ text: string }>()
</script>

<template>
  <p class="scene-countdown" aria-live="assertive">{{ text }}</p>
</template>

<style lang="scss" scoped>
.scene-countdown {
  position: fixed;
  top: 16svh;
  right: 0;
  left: 0;
  color: var(--candle);
  font-family: 'Bona Nova', Georgia, serif;
  font-size: clamp(rem(90), 20vw, rem(240));
  font-weight: 700;
  line-height: 1;
  pointer-events: none;
  text-align: center;
  text-shadow: 0 0 rem(70) var(--candle-glow-strong);
}
</style>
