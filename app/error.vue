<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const title = computed(() =>
  props.error.status === 404 ? 'Page not found' : 'Something went wrong'
)

useHead({ title })

const goToStart = () => clearError({ redirect: '/' })
</script>

<template>
  <main class="error-page container">
    <p class="error-page__status">{{ error.status }}</p>
    <h1>{{ title }}</h1>
    <CustomButton @click="goToStart">Go to the start page</CustomButton>
  </main>
</template>

<style lang="scss" scoped>
.error-page {
  min-height: 100svh;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: rem(24);
}

.error-page__status {
  color: var(--foreground-muted);
}
</style>
