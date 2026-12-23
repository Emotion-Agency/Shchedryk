<script setup lang="ts">
import { ScrollTrigger } from '~/lib/gsap'
import { getScrollManager } from '~/lib/scroll/ScrollManager'

const manager = getScrollManager()

const stopListening = useRouter().afterEach(() =>
  ScrollTrigger.clearScrollMemory('manual')
)

onMounted(() => manager.init())

onBeforeUnmount(() => {
  stopListening()
  manager.destroy()
})
</script>

<template>
  <slot />
</template>
