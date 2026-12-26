<template>
  <div
    class="route-progress"
    :class="{ active }"
    role="progressbar"
    :aria-hidden="!active"
    :aria-valuetext="active ? 'A carregar a página' : undefined"
    aria-label="Carregamento da página"
  />
</template>

<script setup lang="ts">
const active = ref(false)
const nuxtApp = useNuxtApp()

onMounted(() => {
  nuxtApp.hook('page:start', () => {
    active.value = true
  })
  nuxtApp.hook('page:finish', () => {
    active.value = false
  })
})
</script>
