<template>
  <main>
    <PageHeader
      eyebrow="Laboratório"
      title="Limiares de laboratório"
      description="Os números são provisórios e não são metas aprovadas. A pontuação interna não é uma probabilidade."
    >
      <template #actions>
        <span v-if="!listPending && !listError">{{ countLabel }}</span>
      </template>
    </PageHeader>
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <div v-if="listPending && !scenarios.length" class="panel">
      <p class="load-status">
        <BusySpinner />
        A carregar…
      </p>
      <SkeletonBlock />
    </div>
    <p v-else-if="listError" class="state-line error">{{ listError }}</p>
    <div v-else-if="!scenarios.length" class="panel">
      <EmptyState
        title="Nenhum cenário"
        description="Ainda não há versões de limiares nesta organização."
        icon="thresholds"
      />
    </div>
    <div v-else class="timeline">
      <article v-for="scenario in scenarios" :key="scenario.id" class="panel">
        <div class="section-head">
          <h2>{{ scenario.name }} · versão {{ scenario.version }}</h2>
          <span v-if="scenario.active" class="badge success">Activa</span>
        </div>
        <dl class="metric-grid">
          <MetricTile
            label="Picos mínimos"
            :value="scenario.thresholds.minPeaks"
          />
          <MetricTile
            label="Votos mínimos"
            :value="scenario.thresholds.minVotes"
          />
          <MetricTile
            label="Razão de unicidade"
            :value="scenario.thresholds.uniquenessRatio"
          />
          <MetricTile
            label="Concentração"
            :value="scenario.thresholds.minAlignmentConcentration"
          />
        </dl>
        <p class="muted">
          Criado {{ formatLuanda(scenario.createdAt) }} · provisório:
          {{ scenario.provisional ? 'sim' : 'não' }}
        </p>
      </article>
    </div>
    <TablePagination
      v-if="!listError"
      :page="page"
      :page-size="pageSize"
      :total="total"
      :disabled="listPending"
      item-label="versões"
      @update:page="onPage"
      @update:page-size="onPageSize"
    />
    <form v-if="canWrite" class="panel" @submit.prevent="save">
      <h2>Nova versão</h2>
      <p class="required-legend"><RequiredMark /> Campo obrigatório</p>
      <div class="grid-2">
        <label
          ><span class="field-label">Picos mínimos <RequiredMark /></span>
          <input
            v-model.number="form.minPeaks"
            type="number"
            min="1"
            required
        /></label>
        <label
          ><span class="field-label">Votos mínimos <RequiredMark /></span>
          <input
            v-model.number="form.minVotes"
            type="number"
            min="1"
            required
        /></label>
        <label
          ><span class="field-label">Razão de unicidade <RequiredMark /></span>
          <input
            v-model.number="form.uniquenessRatio"
            type="number"
            min="0.1"
            step="0.1"
            required
        /></label>
        <label
          ><span class="field-label">Concentração mínima <RequiredMark /></span>
          <input
            v-model.number="form.minAlignmentConcentration"
            type="number"
            min="0"
            max="1"
            step="0.05"
            required
        /></label>
      </div>
      <label
        ><span class="field-label">Motivo <RequiredMark /></span>
        <textarea v-model="reason" required minlength="3"></textarea>
      </label>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="form-actions">
        <button type="submit" :disabled="pending || !active">
          <BusySpinner v-if="pending" quiet />
          {{ pending ? 'A guardar…' : 'Guardar nova versão' }}
        </button>
      </div>
    </form>
  </main>
</template>

<script setup lang="ts">
import {
  DEFAULT_PAGE_SIZE,
  queryPage,
  queryPageSize,
} from '~/composables/pagination'

type Scenario = {
  id: string
  name: string
  version: number
  active: boolean
  provisional: boolean
  createdAt: string
  thresholds: {
    minPeaks: number
    minVotes: number
    uniquenessRatio: number
    minAlignmentConcentration: number
  }
}
type ScenarioPage = {
  data: Scenario[]
  active: Scenario | null
  page: number
  limit: number
  total: number
  pageCount: number
}

const route = useRoute()
const router = useRouter()
const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const error = ref('')
const pending = ref(false)
const listPending = ref(true)
const listError = ref('')
const reason = ref('')
const form = reactive({
  minPeaks: 6,
  minVotes: 8,
  uniquenessRatio: 1.5,
  minAlignmentConcentration: 0.35,
})

const requestFetch = useRequestFetch()
const toast = useToast()
const page = ref(queryPage(route.query.page))
const pageSize = ref(queryPageSize(route.query.limit))
const scenarios = ref<Scenario[]>([])
const active = ref<Scenario | null>(null)
const total = ref(0)
const formReady = ref(false)

const countLabel = computed(() => {
  return total.value === 1 ? '1 versão' : `${total.value} versões`
})

async function syncQuery() {
  const query: Record<string, string> = {}
  if (page.value > 1) query.page = String(page.value)
  if (pageSize.value !== DEFAULT_PAGE_SIZE) query.limit = String(pageSize.value)
  await router.replace({ query })
}

async function load(resetForm = false) {
  listPending.value = true
  listError.value = ''
  try {
    const params = new URLSearchParams({
      page: String(page.value),
      limit: String(pageSize.value),
    })
    const payload = await requestFetch<ScenarioPage>(
      `/api/v1/scenarios?${params}`,
    )
    scenarios.value = payload.data
    active.value = payload.active
    page.value = payload.page
    pageSize.value = payload.limit
    total.value = payload.total
    if (active.value && (resetForm || !formReady.value)) {
      Object.assign(form, active.value.thresholds)
      formReady.value = true
    }
    await syncQuery()
  } catch (cause) {
    listError.value = errorMessage(cause)
  } finally {
    listPending.value = false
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

async function save() {
  if (!active.value) return
  pending.value = true
  error.value = ''
  try {
    await $fetch(`/api/v1/scenarios/${active.value.id}`, {
      method: 'PUT',
      body: { reason: reason.value, thresholds: { ...form } },
    })
    page.value = 1
    await load(true)
    reason.value = ''
    toast.push('ok', 'Nova versão guardada.')
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}

onMounted(() => {
  void load()
})
</script>
