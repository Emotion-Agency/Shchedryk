<script lang="ts" setup>
import type { ButtonElementProps } from '#shared/types/button'

withDefaults(defineProps<ButtonElementProps>(), { type: 'button' })
</script>

<template>
  <NuxtLink v-if="href" :to="href"><slot /></NuxtLink>
  <button v-else :type><slot /></button>
</template>
