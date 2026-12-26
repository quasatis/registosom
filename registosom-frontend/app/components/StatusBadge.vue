<template>
  <span v-if="tone" class="badge" :class="[tone, { busy: inFlight }]">
    <BusySpinner v-if="inFlight" compact quiet label="A processar" />
    {{ label }}
  </span>
  <span v-else class="muted">{{ label }}</span>
</template>

<script setup lang="ts">
const tones = {
  received: 'info',
  validated: 'success',
  processing: 'info',
  indexed: 'success',
  rejected: 'danger',
  suspended: 'warning',
  accepted: 'success',
  ambiguous: 'warning',
  unknown: 'neutral',
  insufficient_signal: 'warning',
  missing: 'warning',
  authorized: 'success',
  pending: 'warning',
  running: 'info',
  succeeded: 'success',
  failed: 'danger',
  completed: 'success',
  completed_with_errors: 'warning',
  accepted_job: 'success',
  stopped: 'neutral',
  error: 'danger',
  open: 'info',
  closed: 'success',
} as const

const inFlightStates = new Set([
  'received',
  'validated',
  'processing',
  'pending',
  'running',
])

const props = defineProps<{
  value: string | null | undefined
}>()

const tone = computed(() =>
  props.value && props.value in tones
    ? tones[props.value as keyof typeof tones]
    : undefined,
)
const label = computed(() => labelOf(props.value))
const inFlight = computed(() =>
  Boolean(props.value && inFlightStates.has(props.value)),
)
</script>
