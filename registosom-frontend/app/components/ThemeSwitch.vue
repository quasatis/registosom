<template>
  <div class="theme-switch">
    <button
      class="icon-button"
      type="button"
      :aria-expanded="open"
      aria-haspopup="menu"
      :aria-label="`Tema: ${themeLabels[preference]}`"
      @click="open = !open"
    >
      <AppIcon :name="themeIcons[preference]" />
    </button>
    <div v-if="open" class="theme-menu" role="menu" aria-label="Tema">
      <button
        v-for="option in options"
        :key="option"
        type="button"
        role="menuitemradio"
        :aria-checked="preference === option"
        @click="choose(option)"
      >
        <AppIcon :name="themeIcons[option]" />
        {{ themeLabels[option] }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
const options: ThemePreference[] = ['system', 'light', 'dark']
const preference = useThemePreference()
const open = ref(false)

function choose(option: ThemePreference) {
  preference.value = option
  open.value = false
}

function onDocClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.theme-switch')) open.value = false
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKey)
})
</script>
