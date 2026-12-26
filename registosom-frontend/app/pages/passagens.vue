<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Passagens"
      description="Cada linha é uma passagem agregada numa fonte. As horas estão no fuso de Luanda."
    >
      <template #actions>
        <span class="live-indicator">
          <span class="live-dot" />
          Actualização automática
        </span>
        <span v-if="!pending && !error">{{ countLabel }}</span>
      </template>
    </PageHeader>
    <section v-if="liveSources.length" class="panel now-playing-board">
      <div class="section-head">
        <h2>A tocar agora</h2>
      </div>
      <div class="source-strip">
        <div
          v-for="source in liveSources"
          :key="source.id"
          class="source-card"
        >
          <div>
            <strong>
              <span v-if="source.capturing" class="live-dot" />
              {{ source.name }}
            </strong>
            <div v-if="source.nowPlaying">
              {{ source.nowPlaying.title || source.nowPlaying.recordingDocumentId }}
              <div class="muted">{{ source.nowPlaying.artist || '—' }}</div>
            </div>
            <div v-else-if="source.capturing" class="muted">
              Nenhuma passagem aberta
            </div>
            <div v-else class="muted">Sem janelas recentes</div>
          </div>
          <StatusBadge :value="source.status" />
        </div>
      </div>
    </section>
    <FilterBar @submit="applyFilters">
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
    </FilterBar>
    <div class="panel table-wrap">
      <template v-if="pending && !airplays.length">
        <p class="load-status">
          <BusySpinner />
          A carregar…
        </p>
        <SkeletonBlock />
      </template>
      <p v-else-if="error" class="state-line error">{{ error }}</p>
      <EmptyState
        v-else-if="!airplays.length"
        title="Nenhuma passagem"
        description="Ajuste os filtros ou aguarde duas janelas aceites seguidas."
        icon="airplays"
      />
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
            <td class="mono">{{ formatLuanda(airplay.startedAt) }}</td>
            <td class="mono">{{ formatLuanda(airplay.endedAt) }}</td>
            <td class="mono">{{ durationLabel(airplay.durationMs) }}</td>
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
import {
  DEFAULT_PAGE_SIZE,
  LOOKUP_LIMIT,
  queryPage,
  queryPageSize,
  queryText,
} from '~/composables/pagination'

type Source = {
  id: string
  name: string
  status: string
  capturing: boolean
  nowPlaying: {
    recordingDocumentId: string
    title: string | null
    artist: string | null
  } | null
}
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
const liveSources = computed(() =>
  sources.value.filter(
    (source) => source.status === 'running' || source.capturing || source.nowPlaying,
  ),
)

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
    const [payload, sourcePayload] = await Promise.all([
      requestFetch<AirplayPage>(`/api/v1/airplays?${query}`),
      requestFetch<{ data: Source[] }>(
        `/api/v1/monitor-sources?limit=${LOOKUP_LIMIT}`,
      ).catch(() => ({ data: sources.value })),
    ])
    if (stopped || seq !== requestSeq) return
    sources.value = sourcePayload.data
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
