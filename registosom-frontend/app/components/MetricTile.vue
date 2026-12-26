<template>
  <div class="metric-tile" :class="tone">
    <dt>{{ label }}</dt>
    <dd>{{ value }}</dd>
    <p v-if="hint" class="metric-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  hint?: string
  tone?: 'success' | 'warning' | 'danger' | 'info'
}>()
</script>
