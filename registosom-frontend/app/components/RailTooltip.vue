<template>
  <span
    ref="host"
    class="rail-tip-host"
    @mouseenter="scheduleShow"
    @mouseleave="hide"
    @focusin="scheduleShow"
    @focusout="hide"
  >
    <slot />
    <Teleport to="body">
      <div
        v-if="visible"
        :id="tooltipId"
        class="rail-tooltip"
        role="tooltip"
        :style="tooltipStyle"
      >
        {{ text }}
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
const props = defineProps<{
  text: string
  enabled?: boolean
}>()

const host = ref<HTMLElement | null>(null)
const visible = ref(false)
const tooltipStyle = ref<Record<string, string>>({})
const tooltipId = `rail-tip-${Math.random().toString(36).slice(2, 8)}`
let showTimer: ReturnType<typeof setTimeout> | null = null

function canShow() {
  if (!props.enabled || !props.text) return false
  if (!import.meta.client) return false
  return window.matchMedia('(min-width: 901px)').matches
}

function place() {
  const rect = host.value?.getBoundingClientRect()
  if (!rect) return
  tooltipStyle.value = {
    top: `${Math.round(rect.top + rect.height / 2)}px`,
    left: `${Math.round(rect.right + 10)}px`,
  }
}

function scheduleShow() {
  if (!canShow()) return
  if (showTimer) clearTimeout(showTimer)
  showTimer = setTimeout(() => {
    place()
    visible.value = true
  }, 120)
}

function hide() {
  if (showTimer) {
    clearTimeout(showTimer)
    showTimer = null
  }
  visible.value = false
}

function onViewportChange() {
  if (visible.value) place()
}

watch(
  () => props.enabled,
  (enabled) => {
    if (!enabled) hide()
  },
)

onMounted(() => {
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
})

onBeforeUnmount(() => {
  hide()
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
})
</script>
