<script lang="ts" setup>
type Props = {
  title: string
  description: string
  image?: string
  schema?: object
  isHiddenFromSearch?: boolean
}

const props = defineProps<Props>()

const { siteUrl } = useRuntimeConfig().public
const { name, params } = useRoute()
const { path } = useRouter().resolve({ name, params })

const toAbsolute = (address: string) =>
  siteUrl ? new URL(address, siteUrl).href : undefined

const url = toAbsolute(path)
const image = props.image && toAbsolute(props.image)

useSeoMeta({
  title: () => props.title,
  description: () => props.description,
  robots: props.isHiddenFromSearch ? 'noindex' : undefined,
  ogType: 'website',
  ogTitle: () => props.title,
  ogDescription: () => props.description,
  ogUrl: url,
  ogImage: image,
  twitterCard: image ? 'summary_large_image' : 'summary',
})

useHead({
  link: url ? [{ rel: 'canonical', href: url }] : [],
  script: props.schema
    ? [
        {
          type: 'application/ld+json',
          innerHTML: JSON.stringify(props.schema).replaceAll('<', '\\u003c'),
        },
      ]
    : [],
})
</script>

<template>
  <slot />
</template>
