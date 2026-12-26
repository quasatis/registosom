<template>
  <Teleport to="body">
    <div v-if="open" class="drawer-root">
      <button
        class="drawer-backdrop"
        type="button"
        aria-label="Fechar painel"
        @click="close"
      />
      <aside
        class="drawer-panel"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
      >
        <header class="drawer-head">
          <div>
            <p v-if="eyebrow" class="eyebrow">{{ eyebrow }}</p>
            <h2 :id="titleId">{{ title }}</h2>
            <p v-if="description" class="muted">{{ description }}</p>
          </div>
          <button
            class="icon-button"
            type="button"
            aria-label="Fechar"
            @click="close"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <div class="drawer-body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="drawer-foot">
          <slot name="footer" />
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const props = defineProps<{
  open: boolean
  title: string
  eyebrow?: string
  description?: string
}>()

const emit = defineEmits<{
  close: []
}>()

const titleId = `drawer-${Math.random().toString(36).slice(2, 8)}`

function close() {
  emit('close')
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.open) close()
}

watch(
  () => props.open,
  (open) => {
    if (!import.meta.client) return
    document.body.style.overflow = open ? 'hidden' : ''
  },
)

onMounted(() => {
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  if (import.meta.client) document.body.style.overflow = ''
})
</script>
