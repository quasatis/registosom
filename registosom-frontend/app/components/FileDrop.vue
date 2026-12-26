<template>
  <label
    class="file-drop"
    :class="{ filled: Boolean(fileName), disabled }"
    @dragover.prevent
    @drop.prevent="onDrop"
  >
    <AppIcon name="file" :size="20" />
    <span class="file-drop-title">
      {{ label }}
      <RequiredMark v-if="required" />
    </span>
    <span class="file-drop-copy">{{ fileName || hint }}</span>
    <input
      type="file"
      :accept="accept"
      :disabled="disabled"
      @change="onChange"
    />
  </label>
</template>

<script setup lang="ts">
const props = defineProps<{
  label: string
  hint?: string
  accept?: string
  fileName?: string
  disabled?: boolean
  required?: boolean
}>()

const emit = defineEmits<{
  change: [file: File | null]
}>()

function onChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null
  emit('change', file)
}

function onDrop(event: DragEvent) {
  if (props.disabled) return
  const file = event.dataTransfer?.files?.[0] ?? null
  emit('change', file)
}
</script>
