<template>
  <span
    class="busy-spinner"
    :class="{ compact }"
    :role="quiet ? undefined : 'status'"
  >
    <span class="busy-spinner-ring" aria-hidden="true" />
    <span v-if="!quiet" class="visually-hidden">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label?: string
    compact?: boolean
    quiet?: boolean
  }>(),
  { label: 'A carregar', compact: false, quiet: false },
)
</script>
