<script lang="ts" setup>
import type { ButtonProps } from '#shared/types/button'

withDefaults(defineProps<ButtonProps>(), {
  size: 'lg',
  variant: 'primary',
})
</script>

<template>
  <LoFiButton
    class="button"
    :class="[`button--${size}`, `button--${variant}`]"
    :href
    :type
  >
    <span v-if="$slots['start-icon']" class="button__icon">
      <slot name="start-icon" />
    </span>
    <span class="button__content"><slot /></span>
    <span v-if="$slots['end-icon']" class="button__icon">
      <slot name="end-icon" />
    </span>
  </LoFiButton>
</template>

<style lang="scss" scoped>
.button--sm {
  padding: rem(3) rem(12);
  gap: rem(4);
}

.button--md {
  padding: rem(6) rem(12);
  gap: rem(6);
}

.button--lg {
  padding: rem(8) rem(12);
  gap: rem(8);
}

.button__icon {
  flex-shrink: 0;
  font-size: rem(14);
}

.button--lg .button__icon {
  font-size: rem(16);
}

.button__content {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
