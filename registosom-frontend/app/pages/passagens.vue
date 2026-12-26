<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Passagens"
      description="Cada linha é uma passagem agregada. As horas estão no fuso de Luanda."
    >
      <template #actions>
        <span v-if="!pending && !error">{{ countLabel }}</span>
      </template>
    </PageHeader>
    <form class="panel" @submit.prevent="applyFilters">
      <div class="grid-2">
        <label
          >Fonte
          <select v-model="sourceId">
            <option value="">Todas</option>
            <option v-for="source in sources" :key="source.id" :value="source.id">
              {{ source.name }}
            </option>
          </select>
        </label>
        <label
          >Dia
          <input v-model="day" type="date" />
        </label>
      </div>
      <div class="form-actions">
        <button type="submit">Filtrar</button>
      </div>
    </form>
    <div class="panel table-wrap">
      <p v-if="pending && !airplays.length" class="state-line">A carregar…</p>
      <p v-else-if="error" class="state-line error">{{ error }}</p>
      <p v-else-if="!airplays.length" class="state-line">Nenhuma passagem.</p>
      <table v-else>
        <thead>
          <tr>
            <th>Fonte</th>
            <th>Gravação</th>
            <th>Início</th>
            <th>Fim</th>
            <th>Duração</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="airplay in airplays" :key="airplay.id">
            <td>{{ airplay.sourceName }}</td>
            <td>
              {{ airplay.title || airplay.recordingDocumentId }}
              <div class="muted">{{ airplay.artist || '—' }}</div>
            </td>
            <td>{{ formatLuanda(airplay.startedAt) }}</td>
            <td>{{ formatLuanda(airplay.endedAt) }}</td>
            <td>{{ durationLabel(airplay.durationMs) }}</td>
            <td><StatusBadge :value="airplay.status" /></td>
          </tr>
        </tbody>
      </table>
      <TablePagination
        v-if="!error"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :disabled="pending"
        item-label="passagens"
        @update:page="onPage"
        @update:page-size="onPageSize"
      />
    </div>
  </main>
</template>

<script setup lang="ts">
type Source = { id: string; name: string }
type Airplay = {
  id: string
  sourceName: string
  recordingDocumentId: string
  title: string | null
  artist: string | null
  startedAt: string
  endedAt: string
  durationMs: number | null
  status: string
}
type AirplayPage = {
  data: Airplay[]
  page: number
  limit: number
  total: number
  pageCount: number
}

const PAGE_SIZES = [10, 25, 50]
const DEFAULT_PAGE_SIZE = 10

const route = useRoute()
const router = useRouter()
const requestFetch = useRequestFetch()
const sources = ref<Source[]>([])
const airplays = ref<Airplay[]>([])
const sourceId = ref(queryText(route.query.sourceId))
const day = ref(queryText(route.query.day))
const appliedSourceId = ref(sourceId.value)
const appliedDay = ref(day.value)
const page = ref(queryPage(route.query.page))
const pageSize = ref(queryPageSize(route.query.limit))
const total = ref(0)
const pending = ref(true)
const error = ref('')
const loaded = ref(false)

let pollTimer: ReturnType<typeof setInterval> | null = null
let requestSeq = 0
let inFlight = false
let stopped = false

const countLabel = computed(() => {
  if (total.value === 1) return '1 passagem'
  return `${total.value} passagens`
})

function queryText(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function queryPage(value: unknown) {
  const parsed = Number(queryText(value) || 1)
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1
}

function queryPageSize(value: unknown) {
  const parsed = Number(queryText(value) || DEFAULT_PAGE_SIZE)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE
}

function durationLabel(value: number | null) {
  if (value === null) return '—'
  const totalMs = Math.round(value / 1000)
  const minutes = Math.floor(totalMs / 60)
  const seconds = totalMs % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function dayBounds(value: string) {
  if (!value) return { from: '', to: '' }
  const from = new Date(`${value}T00:00:00+01:00`)
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

async function syncQuery() {
  const query: Record<string, string> = {}
  if (sourceId.value) query.sourceId = sourceId.value
  if (day.value) query.day = day.value
  if (page.value > 1) query.page = String(page.value)
  if (pageSize.value !== DEFAULT_PAGE_SIZE) query.limit = String(pageSize.value)
  await router.replace({ query })
}

async function load(quiet = false) {
  if (quiet && (inFlight || stopped)) return
  const seq = ++requestSeq
  inFlight = true
  if (!quiet) {
    appliedSourceId.value = sourceId.value
    appliedDay.value = day.value
    pending.value = true
    error.value = ''
  }
  try {
    const bounds = dayBounds(appliedDay.value)
    const query = new URLSearchParams()
    query.set('page', String(page.value))
    query.set('limit', String(pageSize.value))
    if (appliedSourceId.value) query.set('sourceId', appliedSourceId.value)
    if (bounds.from) query.set('from', bounds.from)
    if (bounds.to) query.set('to', bounds.to)
    const payload = await requestFetch<AirplayPage>(`/api/v1/airplays?${query}`)
    if (stopped || seq !== requestSeq) return
    airplays.value = payload.data
    total.value = payload.total
    page.value = payload.page
    pageSize.value = payload.limit
    error.value = ''
    loaded.value = true
    if (!quiet) await syncQuery()
  } catch (cause) {
    if (stopped || seq !== requestSeq) return
    if (!quiet || !loaded.value) error.value = errorMessage(cause)
  } finally {
    if (seq === requestSeq) {
      inFlight = false
      if (!quiet) pending.value = false
    }
  }
}

async function applyFilters() {
  page.value = 1
  await load()
}

async function onPage(next: number) {
  page.value = next
  await load()
}

async function onPageSize(next: number) {
  pageSize.value = next
  page.value = 1
  await load()
}

onMounted(async () => {
  try {
    const payload = await requestFetch<{ data: Source[] }>(
      '/api/v1/monitor-sources',
    )
    sources.value = payload.data
  } catch {
    sources.value = []
  }
  await load()
  if (stopped) return
  pollTimer = setInterval(() => {
    void load(true)
  }, 2000)
})

onBeforeUnmount(() => {
  stopped = true
  requestSeq += 1
  if (pollTimer) clearInterval(pollTimer)
})
</script>
