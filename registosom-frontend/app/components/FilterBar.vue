<template>
  <form class="filter-bar" @submit.prevent="$emit('submit')">
    <div class="filter-fields">
      <slot />
    </div>
    <div class="filter-actions">
      <slot name="actions" />
      <button type="submit">{{ submitLabel }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    submitLabel?: string
  }>(),
  { submitLabel: 'Filtrar' },
)

defineEmits<{
  submit: []
}>()
</script>
