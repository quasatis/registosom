<template>
  <div class="skeleton-stack" aria-hidden="true">
    <div
      v-for="index in rows"
      :key="index"
      class="skeleton-line"
      :style="{ width: widths[(index - 1) % widths.length] }"
    />
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    rows?: number
  }>(),
  { rows: 5 },
)

const widths = ['100%', '92%', '86%', '96%', '78%']
</script>
