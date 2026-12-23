<template>
  <kbd class="scene-key"><slot /></kbd>
</template>

<style lang="scss" scoped>
.scene-key {
  display: inline-grid;
  place-items: center;
  min-width: rem(28);
  height: rem(28);
  margin: 0 rem(2);
  padding: 0 rem(7);
  border-radius: rem(7);
  background: var(--key);
  box-shadow:
    inset 0 0 0 1px var(--key-edge),
    inset 0 rem(-2) 0 var(--key-side);
  color: var(--foreground);
  font-family: inherit;
  font-size: rem(14);
  font-weight: 500;
  line-height: 1;
  text-shadow: none;
}
</style>
