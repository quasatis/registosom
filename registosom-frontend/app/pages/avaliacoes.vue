<template>
  <main>
    <PageHeader
      eyebrow="Laboratório"
      title="Avaliações"
      description="O conjunto sintético é reproduzível. Um desconhecido não é forçado para o candidato mais próximo. A pontuação não é uma probabilidade."
    />
    <div class="panel toolbar">
      <button type="button" :disabled="pending || !canWrite" @click="start">
        <BusySpinner v-if="pending" quiet />
        {{ pending ? 'A correr…' : 'Correr avaliação sintética' }}
      </button>
      <StatusBadge v-if="run" :value="run.status" />
    </div>
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="pending && !run?.metrics" class="panel">
      <p class="process-strip" role="status">
        <BusySpinner quiet label="A processar" />
        Avaliação em processamento
      </p>
      <SkeletonBlock :rows="4" />
    </div>
    <div v-else-if="!run" class="panel">
      <EmptyState
        title="Nenhuma avaliação nesta sessão"
        description="Corra a avaliação sintética para ver precisão, recuperação e o catálogo de produção."
        icon="evaluations"
      />
    </div>
    <template v-if="run?.metrics">
      <section class="panel">
        <h2>Catálogo sintético</h2>
        <dl class="metric-grid">
          <MetricTile
            label="Precisão"
            :value="percentLabel(run.metrics.synthetic.precision)"
          />
          <MetricTile
            label="Recuperação"
            :value="percentLabel(run.metrics.synthetic.recall)"
          />
          <MetricTile
            label="Falsos positivos por hora"
            :value="run.metrics.synthetic.falsePositivesPerHour ?? '—'"
          />
          <MetricTile
            label="Erro temporal mediano (ms)"
            :value="run.metrics.synthetic.medianAbsoluteTemporalErrorMs ?? '—'"
          />
          <MetricTile
            label="Latência média (ms)"
            :value="run.metrics.synthetic.meanLatencyMs ?? '—'"
          />
          <MetricTile
            label="Cobertura do catálogo"
            :value="percentLabel(run.metrics.synthetic.catalogCoverage)"
          />
        </dl>
      </section>
      <section class="panel">
        <h2>Conjunto autorizado</h2>
        <p v-if="!run.metrics.authorized" class="muted">
          Não foi fornecido um conjunto autorizado em datasets/autorizado.
        </p>
        <dl v-else class="metric-grid">
          <MetricTile
            label="Precisão"
            :value="percentLabel(run.metrics.authorized.precision)"
          />
          <MetricTile
            label="Recuperação"
            :value="percentLabel(run.metrics.authorized.recall)"
          />
          <MetricTile
            label="Falsos positivos por hora"
            :value="run.metrics.authorized.falsePositivesPerHour ?? '—'"
          />
        </dl>
        <h2>Catálogo de produção</h2>
        <dl class="metric-grid">
          <MetricTile
            label="Autorizadas"
            :value="run.metrics.productionCatalog.authorized"
          />
          <MetricTile
            label="Indexadas"
            :value="run.metrics.productionCatalog.indexed"
          />
          <MetricTile
            label="Cobertura"
            :value="percentLabel(run.metrics.productionCatalog.coverage)"
          />
        </dl>
      </section>
      <section class="panel table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Rótulo</th>
              <th>Decisão</th>
              <th>Esperado</th>
              <th>Obtido</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in itemPage.data" :key="item.itemKey">
              <td>{{ item.itemKey }}</td>
              <td>{{ item.label }}</td>
              <td><StatusBadge :value="item.decision" /></td>
              <td class="mono">{{ item.expectedRecordingId || '—' }}</td>
              <td class="mono">{{ item.actualRecordingId || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <TablePagination
          :page="itemPage.page"
          :page-size="itemPageSize"
          :total="itemPage.total"
          item-label="itens"
          @update:page="itemPageNumber = $event"
          @update:page-size="onItemPageSize"
        />
      </section>
    </template>
    <section class="panel table-wrap">
      <div class="section-head">
        <h2>Avaliações anteriores</h2>
        <span v-if="!historyPending && !historyError">{{ historyLabel }}</span>
      </div>
      <template v-if="historyPending && !history.length">
        <p class="load-status">
          <BusySpinner />
          A carregar…
        </p>
        <SkeletonBlock />
      </template>
      <p v-else-if="historyError" class="state-line error">{{ historyError }}</p>
      <EmptyState
        v-else-if="!history.length"
        title="Nenhuma avaliação"
        description="As corridas desta organização aparecem aqui."
        icon="evaluations"
      />
      <table v-else>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Estado</th>
            <th>Cenário</th>
            <th>Precisão</th>
            <th>Recuperação</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="item in history"
            :key="item.id"
            class="clickable"
            @click="openRun(item.id)"
          >
            <td class="mono">{{ formatLuanda(item.createdAt) }}</td>
            <td><StatusBadge :value="item.status" /></td>
            <td>versão {{ item.scenarioVersion }}</td>
            <td>{{ percentLabel(item.metrics?.synthetic?.precision) }}</td>
            <td>{{ percentLabel(item.metrics?.synthetic?.recall) }}</td>
          </tr>
        </tbody>
      </table>
      <TablePagination
        v-if="!historyError"
        :page="historyPage"
        :page-size="historyPageSize"
        :total="historyTotal"
        :disabled="historyPending"
        item-label="avaliações"
        @update:page="onHistoryPage"
        @update:page-size="onHistoryPageSize"
      />
    </section>
  </main>
</template>

<script setup lang="ts">
import {
  DEFAULT_PAGE_SIZE,
  queryPage,
  queryPageSize,
  slicePage,
} from '~/composables/pagination'

type Metrics = {
  precision: number | null
  recall: number | null
  falsePositivesPerHour: number | null
  medianAbsoluteTemporalErrorMs: number | null
  meanLatencyMs: number | null
  catalogCoverage: number | null
}
type Run = {
  id: string
  status: string
  metrics: {
    synthetic: Metrics
    authorized: Metrics | null
    productionCatalog: {
      authorized: number
      indexed: number
      coverage: number | null
    }
  } | null
  items: Array<{
    itemKey: string
    label: string
    decision: string
    expectedRecordingId: string | null
    actualRecordingId: string | null
  }>
}
type HistoryItem = {
  id: string
  status: string
  scenarioVersion: number
  createdAt: string
  metrics: {
    synthetic?: { precision: number | null; recall: number | null }
  } | null
}
type HistoryPage = {
  data: HistoryItem[]
  page: number
  limit: number
  total: number
}

const route = useRoute()
const router = useRouter()
const user = useSessionUser()
const toast = useToast()
const requestFetch = useRequestFetch()
const canWrite = computed(() => user.value?.role !== 'auditor')
const pending = ref(false)
const error = ref('')
const run = ref<Run | null>(null)
const itemPageNumber = ref(1)
const itemPageSize = ref(DEFAULT_PAGE_SIZE)
const history = ref<HistoryItem[]>([])
const historyPage = ref(queryPage(route.query.page))
const historyPageSize = ref(queryPageSize(route.query.limit))
const historyTotal = ref(0)
const historyPending = ref(true)
const historyError = ref('')

const itemPage = computed(() =>
  slicePage(run.value?.items ?? [], itemPageNumber.value, itemPageSize.value),
)
const historyLabel = computed(() => {
  return historyTotal.value === 1
    ? '1 avaliação'
    : `${historyTotal.value} avaliações`
})

async function syncQuery() {
  const query: Record<string, string> = {}
  if (historyPage.value > 1) query.page = String(historyPage.value)
  if (historyPageSize.value !== DEFAULT_PAGE_SIZE) {
    query.limit = String(historyPageSize.value)
  }
  await router.replace({ query })
}

async function loadHistory() {
  historyPending.value = true
  historyError.value = ''
  try {
    const params = new URLSearchParams({
      page: String(historyPage.value),
      limit: String(historyPageSize.value),
    })
    const payload = await requestFetch<HistoryPage>(
      `/api/v1/evaluations?${params}`,
    )
    history.value = payload.data
    historyPage.value = payload.page
    historyPageSize.value = payload.limit
    historyTotal.value = payload.total
    await syncQuery()
  } catch (cause) {
    historyError.value = errorMessage(cause)
  } finally {
    historyPending.value = false
  }
}

async function openRun(id: string) {
  error.value = ''
  try {
    run.value = await $fetch<Run>(`/api/v1/evaluations/${id}`)
    itemPageNumber.value = 1
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}

function onItemPageSize(next: number) {
  itemPageSize.value = next
  itemPageNumber.value = 1
}

async function onHistoryPage(next: number) {
  historyPage.value = next
  await loadHistory()
}

async function onHistoryPageSize(next: number) {
  historyPageSize.value = next
  historyPage.value = 1
  await loadHistory()
}

async function start() {
  pending.value = true
  error.value = ''
  try {
    const accepted = await $fetch<Run>('/api/v1/evaluations', {
      method: 'POST',
      body: { dataset: 'synthetic' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    })
    run.value = accepted
    itemPageNumber.value = 1
    toast.push('ok', 'Avaliação em execução.')
    for (
      let attempt = 0;
      attempt < 40 &&
      run.value &&
      run.value.status !== 'succeeded' &&
      run.value.status !== 'failed';
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      run.value = await $fetch<Run>(`/api/v1/evaluations/${accepted.id}`)
    }
    if (run.value?.status === 'succeeded') {
      toast.push('ok', 'Avaliação concluída.')
    } else if (run.value?.status === 'failed') {
      toast.push('error', 'Avaliação falhada.')
    }
    historyPage.value = 1
    await loadHistory()
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}

onMounted(() => {
  void loadHistory()
})
</script>
