<template>
  <nav v-if="total > 0" class="pagination" aria-label="Paginação">
    <p class="pagination-summary">
      {{ rangeStart }}–{{ rangeEnd }} de {{ total }}
      <span v-if="itemLabel">{{ itemLabel }}</span>
    </p>
    <div class="pagination-controls">
      <button
        class="secondary"
        type="button"
        :disabled="disabled || page <= 1"
        @click="go(page - 1)"
      >
        Anterior
      </button>
      <ol class="pagination-pages">
        <li v-for="(item, index) in pages" :key="`${item}-${index}`">
          <span
            v-if="item === 'ellipsis'"
            class="pagination-ellipsis"
            aria-hidden="true"
            >…</span
          >
          <button
            v-else
            class="secondary pagination-page"
            type="button"
            :aria-current="item === page ? 'page' : undefined"
            :aria-label="`Página ${item}`"
            :disabled="disabled"
            @click="go(item)"
          >
            {{ item }}
          </button>
        </li>
      </ol>
      <button
        class="secondary"
        type="button"
        :disabled="disabled || page >= pageCount"
        @click="go(page + 1)"
      >
        Seguinte
      </button>
    </div>
    <label class="pagination-size">
      Por página
      <select :value="pageSize" :disabled="disabled" @change="onPageSize">
        <option v-for="option in pageSizeOptions" :key="option" :value="option">
          {{ option }}
        </option>
      </select>
    </label>
  </nav>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    page: number
    pageSize: number
    total: number
    disabled?: boolean
    itemLabel?: string
    pageSizeOptions?: number[]
  }>(),
  {
    disabled: false,
    itemLabel: '',
    pageSizeOptions: () => [10, 25, 50],
  },
)

const emit = defineEmits<{
  'update:page': [value: number]
  'update:pageSize': [value: number]
}>()

const pageCount = computed(() =>
  props.total === 0 ? 0 : Math.max(1, Math.ceil(props.total / props.pageSize)),
)
const rangeStart = computed(() =>
  props.total === 0 ? 0 : (props.page - 1) * props.pageSize + 1,
)
const rangeEnd = computed(() =>
  Math.min(props.total, props.page * props.pageSize),
)
const pages = computed(() => pageItems(props.page, pageCount.value))

function go(next: number) {
  if (props.disabled) return
  const clamped = Math.min(Math.max(1, next), Math.max(1, pageCount.value))
  if (clamped === props.page) return
  emit('update:page', clamped)
}

function onPageSize(event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  if (!Number.isFinite(value) || value === props.pageSize) return
  emit('update:pageSize', value)
}

function pageItems(
  current: number,
  totalPages: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }
  const items: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(totalPages - 1, current + 1)
  if (start > 2) items.push('ellipsis')
  for (let value = start; value <= end; value += 1) items.push(value)
  if (end < totalPages - 1) items.push('ellipsis')
  items.push(totalPages)
  return items
}
</script>
