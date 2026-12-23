<script lang="ts">
import { defineAsyncComponent, type FunctionalComponent } from 'vue'
import { hydrateSoon } from '~/lib/hydrateSoon'

const Section: FunctionalComponent = (_props, { slots }) => slots.default?.()

const Later = defineAsyncComponent({
  loader: () => Promise.resolve(Section),
  hydrate: hydrateSoon({ requestIdleCallback, cancelIdleCallback }),
})
</script>

<script setup lang="ts">
const isDeferred = import.meta.server || useNuxtApp().isHydrating
</script>

<template>
  <Later v-if="isDeferred"><slot /></Later>
  <slot v-else />
</template>
