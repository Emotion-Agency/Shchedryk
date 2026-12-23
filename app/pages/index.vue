<script setup lang="ts">
useHead({
  noscript: [
    {
      innerHTML: 'This scene needs JavaScript and a browser with WebGPU.',
      tagPosition: 'bodyClose',
    },
  ],
})
</script>

<template>
  <main>
    <PageMeta
      title="Shchedryk"
      description="An interactive New Year scene in WebGPU: fly a swallow made of light over a snowy Carpathian village, wake the houses and the voices of the carol, and bring in the New Year."
    />
    <SceneShow />
  </main>
</template>
