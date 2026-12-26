<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Relatórios"
      description="O tempo sem janelas é sem captação. Não prova ausência de música. As horas estão no fuso de Luanda."
    />
    <form class="report-toolbar" @submit.prevent="applyPeriod">
      <div class="report-period">
        <label
          >De
          <input v-model="fromDay" type="date" required />
        </label>
        <label
          >Até
          <input v-model="toDay" type="date" required />
        </label>
      </div>
      <div class="report-toolbar-actions">
        <button
          class="secondary"
          type="button"
          @click="openFilters"
        >
          Filtros<span v-if="extraFilterCount"> · {{ extraFilterCount }}</span>
        </button>
        <button type="submit" :disabled="pending">
          <BusySpinner v-if="pending" quiet />
          {{ pending ? 'A filtrar…' : 'Filtrar' }}
        </button>
      </div>
    </form>
    <div v-if="filterChips.length" class="report-filter-chips">
      <button
        v-for="chip in filterChips"
        :key="chip.id"
        class="chip"
        type="button"
        @click="clearChip(chip.id)"
      >
        {{ chip.label }}
        <span aria-hidden="true">×</span>
      </button>
      <button class="chip" type="button" @click="clearExtraFilters">
        Limpar filtros
      </button>
    </div>
    <SideDrawer
      :open="filtersOpen"
      eyebrow="Relatórios"
      title="Filtros"
      description="Fonte, gravação e estado aplicam-se ao período escolhido. A exportação usa os filtros já aplicados."
      @close="closeFilters"
    >
      <form id="report-filters" @submit.prevent="applyDrawerFilters">
        <label
          >Fonte
          <select v-model="sourceId">
            <option value="">Todas</option>
            <option
              v-for="source in sources"
              :key="source.id"
              :value="source.id"
            >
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
          >Estado
          <select v-model="status">
            <option value="">Todos</option>
            <option value="open">Aberta</option>
            <option value="closed">Fechada</option>
          </select>
        </label>
      </form>
      <div class="report-export">
        <p class="muted">Exportar o relatório aplicado</p>
        <div class="row">
          <button
            class="secondary"
            type="button"
            :disabled="pending || Boolean(exporting) || !report"
            @click="exportReport('csv')"
          >
            <BusySpinner v-if="exporting === 'csv'" quiet />
            {{ exporting === 'csv' ? 'A exportar…' : 'CSV' }}
          </button>
          <button
            class="secondary"
            type="button"
            :disabled="pending || Boolean(exporting) || !report"
            @click="exportReport('xlsx')"
          >
            <BusySpinner v-if="exporting === 'xlsx'" quiet />
            {{ exporting === 'xlsx' ? 'A exportar…' : 'Excel' }}
          </button>
          <button
            class="secondary"
            type="button"
            :disabled="pending || Boolean(exporting) || !report"
            @click="exportReport('pdf')"
          >
            <BusySpinner v-if="exporting === 'pdf'" quiet />
            {{ exporting === 'pdf' ? 'A exportar…' : 'PDF' }}
          </button>
        </div>
      </div>
      <template #footer>
        <button class="secondary" type="button" @click="closeFilters">
          Cancelar
        </button>
        <button type="submit" form="report-filters" :disabled="pending">
          Aplicar filtros
        </button>
      </template>
    </SideDrawer>
    <p v-if="error" class="error">{{ error }}</p>
    <section v-if="pending && !report" class="panel">
      <p class="load-status">
        <BusySpinner />
        A carregar…
      </p>
      <SkeletonBlock :rows="6" />
    </section>
    <section v-if="report" class="panel">
      <div class="section-head">
        <h2>Cobertura e decisões</h2>
        <strong>{{ percentLabel(report.coverage.ratio) }}</strong>
      </div>
      <div class="coverage-meter" aria-hidden="true">
        <span
          :style="{ width: `${Math.round(report.coverage.ratio * 100)}%` }"
        />
      </div>
      <dl class="metric-grid">
        <MetricTile label="Passagens" :value="report.plays.count" />
        <MetricTile
          label="Duração identificada"
          :value="durationLabel(report.plays.identifiedDurationMs)"
        />
        <MetricTile
          label="Tempo captado"
          :value="durationLabel(report.coverage.capturedMs)"
        />
        <MetricTile
          label="Sem captação"
          :value="durationLabel(report.coverage.uncoveredMs)"
        />
        <MetricTile
          label="Cobertura"
          :value="percentLabel(report.coverage.ratio)"
        />
        <MetricTile
          label="Sem correspondência"
          :value="report.windows.unknown"
        />
        <MetricTile label="Ambíguas" :value="report.windows.ambiguous" />
        <MetricTile
          label="Sinal insuficiente"
          :value="report.windows.insufficient_signal"
        />
        <MetricTile
          label="Janelas falhadas"
          :value="report.windows.failed"
          :tone="report.windows.failed ? 'danger' : undefined"
        />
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
      <template v-if="pending && !report">
        <p class="load-status">
          <BusySpinner />
          A carregar…
        </p>
        <SkeletonBlock />
      </template>
      <EmptyState
        v-else-if="report && !report.airplays.data.length"
        title="Nenhuma passagem neste período"
        description="Alargue o intervalo ou escolha outra fonte."
        icon="airplays"
      />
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
            <td class="mono">{{ formatLuanda(airplay.startedAt) }}</td>
            <td class="mono">{{ formatLuanda(airplay.endedAt) }}</td>
            <td class="mono">{{ durationLabel(airplay.durationMs) }}</td>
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
      <template v-if="pending && !report">
        <p class="load-status">
          <BusySpinner />
          A carregar…
        </p>
        <SkeletonBlock />
      </template>
      <EmptyState
        v-else-if="report && !report.unknowns.data.length"
        title="Nenhuma janela sem identificação"
        description="Não há janelas desconhecidas, ambíguas ou insuficientes neste período."
        icon="monitor"
      />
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
            <td class="mono">{{ formatLuanda(window.startedAt) }}</td>
            <td class="mono">{{ formatLuanda(window.endedAt) }}</td>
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
import {
  DEFAULT_PAGE_SIZE,
  LOOKUP_LIMIT,
  queryPage,
  queryPageSize,
  queryText,
} from '~/composables/pagination'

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
const exporting = ref<'csv' | 'xlsx' | 'pdf' | null>(null)
const error = ref('')
const filtersOpen = ref(false)

const playCountLabel = computed(() => {
  const count = report.value?.airplays.total ?? 0
  return count === 1 ? '1 passagem' : `${count} passagens`
})
const unknownCountLabel = computed(() => {
  const count = report.value?.unknowns.total ?? 0
  return count === 1 ? '1 janela' : `${count} janelas`
})
const extraFilterCount = computed(() => {
  return [applied.sourceId, applied.recordingId, applied.status].filter(Boolean)
    .length
})
const filterChips = computed(() => {
  const chips: Array<{ id: 'sourceId' | 'recordingId' | 'status'; label: string }> =
    []
  if (applied.sourceId) {
    const source = sources.value.find((item) => item.id === applied.sourceId)
    chips.push({
      id: 'sourceId',
      label: `Fonte: ${source?.name || applied.sourceId}`,
    })
  }
  if (applied.recordingId) {
    const recording = recordings.value.find(
      (item) => item.documentId === applied.recordingId,
    )
    chips.push({
      id: 'recordingId',
      label: recording
        ? `Gravação: ${recording.title} — ${recording.artist}`
        : `Gravação: ${applied.recordingId}`,
    })
  }
  if (applied.status) {
    chips.push({
      id: 'status',
      label: `Estado: ${applied.status === 'open' ? 'Aberta' : 'Fechada'}`,
    })
  }
  return chips
})

function restoreDraftFilters() {
  sourceId.value = applied.sourceId
  recordingId.value = applied.recordingId
  status.value = applied.status
}

function openFilters() {
  restoreDraftFilters()
  filtersOpen.value = true
}

function closeFilters() {
  restoreDraftFilters()
  filtersOpen.value = false
}

async function syncQuery() {
  const query: Record<string, string> = {}
  if (applied.sourceId) query.sourceId = applied.sourceId
  if (applied.recordingId) query.recordingId = applied.recordingId
  if (applied.fromDay) query.from = applied.fromDay
  if (applied.toDay) query.to = applied.toDay
  if (applied.status) query.status = applied.status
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
  try {
    if (applied.toDay < applied.fromDay) {
      throw new Error(
        'A data final deve ser igual ou posterior à data inicial.',
      )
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
    if (applied.recordingId)
      query.set('recordingDocumentId', applied.recordingId)
    if (applied.status) query.set('status', applied.status)
    report.value = await requestFetch<UsageReport>(
      `/api/v1/usage-reports?${query}`,
    )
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

async function applyPeriod() {
  applied.fromDay = fromDay.value
  applied.toDay = toDay.value
  page.value = 1
  unknownPage.value = 1
  await load()
}

async function applyDrawerFilters() {
  applied.sourceId = sourceId.value
  applied.recordingId = recordingId.value
  applied.status = status.value
  applied.fromDay = fromDay.value
  applied.toDay = toDay.value
  page.value = 1
  unknownPage.value = 1
  filtersOpen.value = false
  await load()
}

async function clearChip(id: 'sourceId' | 'recordingId' | 'status') {
  applied[id] = ''
  restoreDraftFilters()
  page.value = 1
  unknownPage.value = 1
  await load()
}

async function clearExtraFilters() {
  applied.sourceId = ''
  applied.recordingId = ''
  applied.status = ''
  restoreDraftFilters()
  page.value = 1
  unknownPage.value = 1
  await load()
}

async function exportReport(format: 'csv' | 'xlsx' | 'pdf') {
  if (!report.value) return
  exporting.value = format
  error.value = ''
  try {
    const bounds = periodBounds(applied.fromDay, applied.toDay)
    const query = new URLSearchParams()
    query.set('from', bounds.from)
    query.set('to', bounds.to)
    if (applied.sourceId) query.set('sourceId', applied.sourceId)
    if (applied.recordingId)
      query.set('recordingDocumentId', applied.recordingId)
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
    exporting.value = null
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
      requestFetch<{ data: Source[] }>(
        `/api/v1/monitor-sources?limit=${LOOKUP_LIMIT}`,
      ),
      requestFetch<{ data: Recording[] }>(
        `/api/v1/recordings?limit=${LOOKUP_LIMIT}`,
      ),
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
