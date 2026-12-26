<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Relatórios"
      description="O tempo sem janelas é sem captação. Não prova ausência de música. As horas estão no fuso de Luanda."
    />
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
          >Gravação
          <select v-model="recordingId">
            <option value="">Todas</option>
            <option
              v-for="recording in recordings"
              :key="recording.documentId"
              :value="recording.documentId"
            >
              {{ recording.title }} — {{ recording.artist }}
            </option>
          </select>
        </label>
        <label
          >De
          <input v-model="fromDay" type="date" required />
        </label>
        <label
          >Até
          <input v-model="toDay" type="date" required />
        </label>
        <label
          >Estado
          <select v-model="status">
            <option value="">Todos</option>
            <option value="open">Aberta</option>
            <option value="closed">Fechada</option>
          </select>
        </label>
      </div>
      <div class="form-actions">
        <button
          class="secondary"
          type="button"
          :disabled="pending || exporting || !report"
          @click="exportReport('csv')"
        >
          Exportar CSV
        </button>
        <button
          class="secondary"
          type="button"
          :disabled="pending || exporting || !report"
          @click="exportReport('xlsx')"
        >
          Exportar Excel
        </button>
        <button
          class="secondary"
          type="button"
          :disabled="pending || exporting || !report"
          @click="exportReport('pdf')"
        >
          Exportar PDF
        </button>
        <button type="submit">Filtrar</button>
      </div>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <section v-if="report" class="panel">
      <h2>Cobertura e decisões</h2>
      <dl class="metrics">
        <div>
          <dt>Passagens</dt>
          <dd>{{ report.plays.count }}</dd>
        </div>
        <div>
          <dt>Duração identificada</dt>
          <dd>{{ durationLabel(report.plays.identifiedDurationMs) }}</dd>
        </div>
        <div>
          <dt>Tempo captado</dt>
          <dd>{{ durationLabel(report.coverage.capturedMs) }}</dd>
        </div>
        <div>
          <dt>Sem captação</dt>
          <dd>{{ durationLabel(report.coverage.uncoveredMs) }}</dd>
        </div>
        <div>
          <dt>Cobertura</dt>
          <dd>{{ percent(report.coverage.ratio) }}</dd>
        </div>
        <div>
          <dt>Sem correspondência</dt>
          <dd>{{ report.windows.unknown }}</dd>
        </div>
        <div>
          <dt>Ambíguas</dt>
          <dd>{{ report.windows.ambiguous }}</dd>
        </div>
        <div>
          <dt>Sinal insuficiente</dt>
          <dd>{{ report.windows.insufficient_signal }}</dd>
        </div>
        <div>
          <dt>Janelas falhadas</dt>
          <dd>{{ report.windows.failed }}</dd>
        </div>
      </dl>
      <p class="muted">
        Sem captação é o tempo do período sem janelas recebidas. Não é silêncio
        nem prova de que não houve música.
      </p>
    </section>
    <section class="panel table-wrap">
      <div class="section-head">
        <h2>Passagens identificadas</h2>
        <span v-if="report">{{ playCountLabel }}</span>
      </div>
      <p v-if="pending && !report" class="state-line">A carregar…</p>
      <p v-else-if="report && !report.airplays.data.length" class="state-line">
        Nenhuma passagem neste período.
      </p>
      <table v-else-if="report">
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
          <tr v-for="airplay in report.airplays.data" :key="airplay.id">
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
        v-if="report && !error"
        :page="page"
        :page-size="pageSize"
        :total="report.airplays.total"
        :disabled="pending"
        item-label="passagens"
        @update:page="onPage"
        @update:page-size="onPageSize"
      />
    </section>
    <section class="panel table-wrap">
      <div class="section-head">
        <h2>Janelas sem identificação</h2>
        <span v-if="report">{{ unknownCountLabel }}</span>
      </div>
      <p v-if="pending && !report" class="state-line">A carregar…</p>
      <p v-else-if="report && !report.unknowns.data.length" class="state-line">
        Nenhuma janela desconhecida, ambígua ou insuficiente neste período.
      </p>
      <table v-else-if="report">
        <thead>
          <tr>
            <th>Fonte</th>
            <th>Início</th>
            <th>Fim</th>
            <th>Decisão</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="window in report.unknowns.data" :key="window.id">
            <td>{{ window.sourceName }}</td>
            <td>{{ formatLuanda(window.startedAt) }}</td>
            <td>{{ formatLuanda(window.endedAt) }}</td>
            <td><StatusBadge :value="window.decision" /></td>
          </tr>
        </tbody>
      </table>
      <TablePagination
        v-if="report && !error"
        :page="unknownPage"
        :page-size="unknownPageSize"
        :total="report.unknowns.total"
        :disabled="pending"
        item-label="janelas"
        @update:page="onUnknownPage"
        @update:page-size="onUnknownPageSize"
      />
    </section>
  </main>
</template>

<script setup lang="ts">
type Source = { id: string; name: string }
type Recording = { documentId: string; title: string; artist: string }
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
type UnknownWindow = {
  id: string
  sourceName: string
  startedAt: string
  endedAt: string
  decision: string | null
}
type UsageReport = {
  coverage: {
    periodMs: number
    sourceCount: number
    capturedMs: number
    uncoveredMs: number
    ratio: number
  }
  windows: {
    unknown: number
    ambiguous: number
    insufficient_signal: number
    failed: number
  }
  plays: { count: number; identifiedDurationMs: number }
  airplays: {
    data: Airplay[]
    page: number
    limit: number
    total: number
    pageCount: number
  }
  unknowns: {
    data: UnknownWindow[]
    page: number
    limit: number
    total: number
    pageCount: number
  }
}

const PAGE_SIZES = [10, 25, 50]
const DEFAULT_PAGE_SIZE = 10

const route = useRoute()
const router = useRouter()
const requestFetch = useRequestFetch()
const sources = ref<Source[]>([])
const recordings = ref<Recording[]>([])
const sourceId = ref(queryText(route.query.sourceId))
const recordingId = ref(queryText(route.query.recordingId))
const fromDay = ref(queryText(route.query.from) || luandaToday())
const toDay = ref(queryText(route.query.to) || luandaToday())
const status = ref(queryText(route.query.status))
const applied = reactive({
  sourceId: sourceId.value,
  recordingId: recordingId.value,
  fromDay: fromDay.value,
  toDay: toDay.value,
  status: status.value,
})
const page = ref(queryPage(route.query.page))
const pageSize = ref(queryPageSize(route.query.limit))
const unknownPage = ref(queryPage(route.query.unknownPage))
const unknownPageSize = ref(queryPageSize(route.query.unknownLimit))
const report = ref<UsageReport | null>(null)
const pending = ref(true)
const exporting = ref(false)
const error = ref('')

const playCountLabel = computed(() => {
  const count = report.value?.airplays.total ?? 0
  return count === 1 ? '1 passagem' : `${count} passagens`
})
const unknownCountLabel = computed(() => {
  const count = report.value?.unknowns.total ?? 0
  return count === 1 ? '1 janela' : `${count} janelas`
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

function luandaToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Luanda',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function dayStart(value: string) {
  return new Date(`${value}T00:00:00+01:00`)
}

function periodBounds(fromValue: string, toValue: string) {
  const from = dayStart(fromValue)
  const to = new Date(dayStart(toValue).getTime() + 24 * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

function durationLabel(value: number | null) {
  if (value === null) return '—'
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function percent(value: number) {
  return `${Math.round(value * 1000) / 10}%`
}

async function syncQuery() {
  const query: Record<string, string> = {}
  if (sourceId.value) query.sourceId = sourceId.value
  if (recordingId.value) query.recordingId = recordingId.value
  if (fromDay.value) query.from = fromDay.value
  if (toDay.value) query.to = toDay.value
  if (status.value) query.status = status.value
  if (page.value > 1) query.page = String(page.value)
  if (pageSize.value !== DEFAULT_PAGE_SIZE) query.limit = String(pageSize.value)
  if (unknownPage.value > 1) query.unknownPage = String(unknownPage.value)
  if (unknownPageSize.value !== DEFAULT_PAGE_SIZE) {
    query.unknownLimit = String(unknownPageSize.value)
  }
  await router.replace({ query })
}

async function load() {
  pending.value = true
  error.value = ''
  applied.sourceId = sourceId.value
  applied.recordingId = recordingId.value
  applied.fromDay = fromDay.value
  applied.toDay = toDay.value
  applied.status = status.value
  try {
    if (applied.toDay < applied.fromDay) {
      throw new Error('A data final deve ser igual ou posterior à data inicial.')
    }
    const bounds = periodBounds(applied.fromDay, applied.toDay)
    const query = new URLSearchParams()
    query.set('from', bounds.from)
    query.set('to', bounds.to)
    query.set('page', String(page.value))
    query.set('limit', String(pageSize.value))
    query.set('unknownPage', String(unknownPage.value))
    query.set('unknownLimit', String(unknownPageSize.value))
    if (applied.sourceId) query.set('sourceId', applied.sourceId)
    if (applied.recordingId) query.set('recordingDocumentId', applied.recordingId)
    if (applied.status) query.set('status', applied.status)
    report.value = await requestFetch<UsageReport>(`/api/v1/usage-reports?${query}`)
    page.value = report.value.airplays.page
    pageSize.value = report.value.airplays.limit
    unknownPage.value = report.value.unknowns.page
    unknownPageSize.value = report.value.unknowns.limit
    await syncQuery()
  } catch (cause) {
    report.value = null
    error.value =
      cause instanceof Error && cause.message.startsWith('A data')
        ? cause.message
        : errorMessage(cause)
  } finally {
    pending.value = false
  }
}

async function applyFilters() {
  page.value = 1
  unknownPage.value = 1
  await load()
}

async function exportReport(format: 'csv' | 'xlsx' | 'pdf') {
  if (!report.value) return
  exporting.value = true
  error.value = ''
  try {
    const bounds = periodBounds(applied.fromDay, applied.toDay)
    const query = new URLSearchParams()
    query.set('from', bounds.from)
    query.set('to', bounds.to)
    if (applied.sourceId) query.set('sourceId', applied.sourceId)
    if (applied.recordingId) query.set('recordingDocumentId', applied.recordingId)
    if (applied.status) query.set('status', applied.status)
    const payload = await requestFetch<Blob>(
      `/api/v1/usage-reports.${format}?${query}`,
      { responseType: 'blob' },
    )
    const blob =
      payload instanceof Blob
        ? payload
        : new Blob([payload], {
            type:
              format === 'csv'
                ? 'text/csv;charset=utf-8'
                : format === 'xlsx'
                  ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  : 'application/pdf',
          })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `relatorio-utilizacao-${applied.fromDay}-${applied.toDay}.${format}`
    link.click()
    URL.revokeObjectURL(url)
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    exporting.value = false
  }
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

async function onUnknownPage(next: number) {
  unknownPage.value = next
  await load()
}

async function onUnknownPageSize(next: number) {
  unknownPageSize.value = next
  unknownPage.value = 1
  await load()
}

onMounted(async () => {
  try {
    const [sourcePayload, recordingPayload] = await Promise.all([
      requestFetch<{ data: Source[] }>('/api/v1/monitor-sources'),
      requestFetch<{ data: Recording[] }>('/api/v1/recordings?limit=100'),
    ])
    sources.value = sourcePayload.data
    recordings.value = recordingPayload.data
  } catch {
    sources.value = []
    recordings.value = []
  }
  await load()
})
</script>
