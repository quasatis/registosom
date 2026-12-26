<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>

<script setup lang="ts">
const route = useRoute()
const resolved = useResolvedTheme()

useHead({
  title: computed(() => documentTitle(route.path)),
  htmlAttrs: {
    'data-theme': resolved,
    style: computed(() => `color-scheme: ${resolved.value}`),
  },
  meta: [
    {
      name: 'theme-color',
      content: computed(() => themeColor(resolved.value)),
    },
  ],
})
</script>
