<template>
  <main>
    <PageHeader
      eyebrow="Laboratório"
      title="Limiares de laboratório"
      description="Os números são provisórios e não são metas aprovadas. A pontuação interna não é uma probabilidade."
    />
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <div v-if="!scenarios.length" class="panel">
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
    <form v-if="canWrite" class="panel" @submit.prevent="save">
      <h2>Nova versão</h2>
      <div class="grid-2">
        <label
          >Picos mínimos<input
            v-model.number="form.minPeaks"
            type="number"
            min="1"
            required
        /></label>
        <label
          >Votos mínimos<input
            v-model.number="form.minVotes"
            type="number"
            min="1"
            required
        /></label>
        <label
          >Razão de unicidade<input
            v-model.number="form.uniquenessRatio"
            type="number"
            min="0.1"
            step="0.1"
            required
        /></label>
        <label
          >Concentração mínima<input
            v-model.number="form.minAlignmentConcentration"
            type="number"
            min="0"
            max="1"
            step="0.05"
            required
        /></label>
      </div>
      <label
        >Motivo<textarea v-model="reason" required minlength="3"></textarea>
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

const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const error = ref('')
const pending = ref(false)
const reason = ref('')
const form = reactive({
  minPeaks: 6,
  minVotes: 8,
  uniquenessRatio: 1.5,
  minAlignmentConcentration: 0.35,
})

const requestFetch = useRequestFetch()
const toast = useToast()
const { data, refresh } = await useAsyncData('cenarios', () =>
  requestFetch<{ data: Scenario[] }>('/api/v1/scenarios'),
)
const scenarios = computed(() => data.value?.data ?? [])
const active = computed(() =>
  scenarios.value.find((scenario) => scenario.active),
)
if (active.value) Object.assign(form, active.value.thresholds)

async function save() {
  if (!active.value) return
  pending.value = true
  error.value = ''
  try {
    await $fetch(`/api/v1/scenarios/${active.value.id}`, {
      method: 'PUT',
      body: { reason: reason.value, thresholds: { ...form } },
    })
    await refresh()
    reason.value = ''
    toast.push('ok', 'Nova versão guardada.')
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}
</script>
