<script setup lang="ts">
import { pageTransition } from '~/lib/pageTransition'

const isDev = import.meta.dev

onMounted(async () => {
  const { hello } = await import('~/lib/hello')
  hello()
})
</script>

<template>
  <div id="app">
    <NuxtRouteAnnouncer />
    <LazyAppGrid v-if="isDev" />
    <SmoothScroll>
      <NuxtLayout>
        <NuxtPage :transition="pageTransition" />
      </NuxtLayout>
    </SmoothScroll>
  </div>
</template>
