<template>
  <Teleport to="body">
    <div v-if="open" class="palette-root">
      <button
        class="drawer-backdrop"
        type="button"
        aria-label="Fechar pesquisa"
        @click="close"
      />
      <div
        class="palette-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Ir para"
      >
        <label class="palette-search">
          <AppIcon name="search" />
          <input
            ref="input"
            v-model="query"
            type="search"
            placeholder="Páginas, gravações…"
            autocomplete="off"
            @keydown="onKey"
          />
          <kbd>Esc</kbd>
        </label>
        <ul class="palette-list" role="listbox">
          <li v-if="!results.length" class="palette-empty">Sem resultados.</li>
          <li v-for="(item, index) in results" :key="item.id">
            <button
              type="button"
              class="palette-item"
              :class="{ active: index === active }"
              @mouseenter="active = index"
              @click="go(item)"
            >
              <AppIcon :name="item.icon" />
              <span>
                <strong>{{ item.label }}</strong>
                <small>{{ item.hint }}</small>
              </span>
            </button>
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
type PaletteItem = {
  id: string
  label: string
  hint: string
  icon: string
  to?: string
  theme?: ThemePreference
}

const open = useCommandPaletteOpen()
const preference = useThemePreference()
const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement | null>(null)
const recordings = ref<
  Array<{ documentId: string; title: string; artist: string }>
>([])

const results = computed(() => {
  const needle = query.value.trim().toLowerCase()
  const pages: PaletteItem[] = navItems.map((item) => ({
    id: `page-${item.to}`,
    label: item.label,
    hint:
      item.group === 'laboratorio'
        ? 'Laboratório'
        : item.group === 'painel'
          ? 'Painel'
          : 'Operação',
    icon: item.icon,
    to: item.to,
  }))
  const themes: PaletteItem[] = (
    ['system', 'light', 'dark'] as ThemePreference[]
  ).map((theme) => ({
    id: `theme-${theme}`,
    label: `Tema: ${themeLabels[theme]}`,
    hint: preference.value === theme ? 'Tema actual' : 'Aparência',
    icon: themeIcons[theme],
    theme,
  }))
  const tracks: PaletteItem[] = recordings.value.map((recording) => ({
    id: `recording-${recording.documentId}`,
    label: recording.title,
    hint: recording.artist,
    icon: 'recordings',
    to: `/gravacoes?q=${encodeURIComponent(recording.title)}`,
  }))
  const pageMatches = needle
    ? pages.filter(
        (item) =>
          item.label.toLowerCase().includes(needle) ||
          item.hint.toLowerCase().includes(needle),
      )
    : pages
  const themeMatches = needle
    ? themes.filter(
        (item) =>
          item.label.toLowerCase().includes(needle) ||
          item.hint.toLowerCase().includes(needle),
      )
    : themes
  return [...pageMatches, ...themeMatches, ...tracks].slice(0, 12)
})

watch(results, () => {
  active.value = 0
})

let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchSeq = 0

async function loadRecordings(needle: string) {
  const seq = ++searchSeq
  try {
    const params = new URLSearchParams({ limit: '12' })
    if (needle) params.set('q', needle)
    const payload = await $fetch<{
      data: Array<{ documentId: string; title: string; artist: string }>
    }>(`/api/v1/recordings?${params}`)
    if (seq !== searchSeq) return
    recordings.value = payload.data
  } catch {
    if (seq !== searchSeq) return
    recordings.value = []
  }
}

watch(open, async (value) => {
  if (!value) return
  query.value = ''
  active.value = 0
  await nextTick()
  input.value?.focus()
  await loadRecordings('')
})

watch(query, (value) => {
  if (!open.value) return
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void loadRecordings(value.trim())
  }, 200)
})

function close() {
  open.value = false
}

function go(item: PaletteItem) {
  close()
  if (item.theme) {
    preference.value = item.theme
    return
  }
  if (item.to) void navigateTo(item.to)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = Math.min(
      active.value + 1,
      Math.max(results.value.length - 1, 0),
    )
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const item = results.value[active.value]
    if (item) go(item)
  } else if (event.key === 'Escape') {
    close()
  }
}

function onGlobalKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    open.value = !open.value
  } else if (event.key === 'Escape' && open.value) {
    close()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
  if (searchTimer) clearTimeout(searchTimer)
  searchSeq += 1
})
</script>
