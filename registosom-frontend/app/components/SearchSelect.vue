<template>
  <div
    ref="root"
    class="search-select"
    :class="{ open, disabled }"
    @keydown.escape.stop="onEscape"
  >
    <span v-if="label" :id="labelId" class="search-select-label">{{
      label
    }}</span>
    <button
      class="search-select-trigger"
      type="button"
      :disabled="disabled"
      :aria-labelledby="label ? `${labelId} ${valueId}` : undefined"
      :aria-expanded="open"
      aria-haspopup="listbox"
      @click="toggle"
      @keydown="onTriggerKey"
    >
      <span :id="valueId">{{ selectedLabel }}</span>
      <AppIcon name="chevron" />
    </button>
    <div v-if="open" class="search-select-menu">
      <label class="search-select-query">
        <AppIcon name="search" />
        <input
          ref="queryInput"
          v-model="query"
          type="search"
          :placeholder="searchPlaceholder"
          autocomplete="off"
          @keydown="onQueryKey"
        />
      </label>
      <ul class="search-select-list" role="listbox">
        <li v-if="!filtered.length" class="search-select-empty">
          Sem resultados.
        </li>
        <li v-for="(option, index) in filtered" :key="option.value || option.label">
          <button
            class="search-select-option"
            type="button"
            role="option"
            :aria-selected="option.value === modelValue"
            :class="{
              active: index === active,
              selected: option.value === modelValue,
            }"
            @mouseenter="active = index"
            @click="choose(option.value)"
          >
            {{ option.label }}
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
export type SearchSelectOption = {
  value: string
  label: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SearchSelectOption[]
    label?: string
    searchPlaceholder?: string
    disabled?: boolean
  }>(),
  {
    label: '',
    searchPlaceholder: 'Pesquisar…',
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const root = ref<HTMLElement | null>(null)
const queryInput = ref<HTMLInputElement | null>(null)
const open = ref(false)
const query = ref('')
const active = ref(0)
const fieldId = Math.random().toString(36).slice(2, 8)
const labelId = `search-select-label-${fieldId}`
const valueId = `search-select-value-${fieldId}`

const selectedLabel = computed(() => {
  const match = props.options.find((option) => option.value === props.modelValue)
  return match?.label || props.modelValue || props.options[0]?.label || ''
})

const filtered = computed(() => {
  const needle = fold(query.value)
  if (!needle) return props.options
  return props.options.filter((option) => fold(option.label).includes(needle))
})

function fold(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
}

function toggle() {
  if (props.disabled) return
  if (open.value) close()
  else openMenu()
}

async function openMenu() {
  open.value = true
  query.value = ''
  const selectedIndex = props.options.findIndex(
    (option) => option.value === props.modelValue,
  )
  active.value = selectedIndex >= 0 ? selectedIndex : 0
  await nextTick()
  queryInput.value?.focus()
}

function close() {
  open.value = false
  query.value = ''
}

function choose(value: string) {
  emit('update:modelValue', value)
  close()
}

function move(delta: number) {
  if (!filtered.value.length) return
  const next = active.value + delta
  if (next < 0) active.value = filtered.value.length - 1
  else if (next >= filtered.value.length) active.value = 0
  else active.value = next
}

function chooseActive() {
  const option = filtered.value[active.value]
  if (option) choose(option.value)
}

function onTriggerKey(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!open.value) openMenu()
  }
}

function onQueryKey(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    chooseActive()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function onEscape(event: KeyboardEvent) {
  if (!open.value) return
  event.preventDefault()
  close()
}

function onPointerDown(event: PointerEvent) {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && root.value?.contains(target)) return
  close()
}

watch(filtered, (options) => {
  if (active.value >= options.length) active.value = 0
})

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown)
})
</script>
