<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import { pictureFault } from '~/lib/pictureFault'

type Pixels = number | `${number}`

const { src, alt, width, height, sizes, loading, fetchpriority } = defineProps<{
  src: string
  alt: string
  width: Pixels
  height: Pixels
  sizes?: string
  loading?: 'lazy' | 'eager'
  fetchpriority?: 'high' | 'low' | 'auto'
}>()

const VECTOR = /\.svg(?:[?#]|$)/i

const picture = useTemplateRef<ComponentPublicInstance>('picture')

const format = computed(() => (VECTOR.test(src) ? 'svg' : undefined))
const whenLoaded = computed(
  () => loading ?? (fetchpriority === 'high' ? 'eager' : 'lazy')
)

if (import.meta.dev) {
  const { screens = {} } = useImage().options
  onMounted(() => {
    const image = picture.value?.$el
    if (format.value || !(image instanceof HTMLImageElement)) return
    const fault = pictureFault({
      asked: sizes,
      sizes: image.sizes,
      srcset: image.srcset,
      width: Number(width),
      drawnWidth: image.clientWidth,
      widestScreen: Math.max(...Object.values(screens).map(Number)),
    })
    if (fault) console.warn(`CustomImage ${src}: ${fault}`, image)
  })
}
</script>

<template>
  <NuxtImg
    ref="picture"
    :src
    :alt
    :width
    :height
    :sizes
    :format
    :loading="whenLoaded"
    :fetchpriority
  />
</template>
