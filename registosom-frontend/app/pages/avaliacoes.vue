<template>
  <main>
    <PageHeader
      eyebrow="Laboratório"
      title="Avaliações"
      description="O conjunto sintético é reproduzível. Um desconhecido não é forçado para o candidato mais próximo. A pontuação não é uma probabilidade."
    />
    <div class="panel toolbar">
      <button type="button" :disabled="pending || !canWrite" @click="start">
        Correr avaliação sintética
      </button>
      <StatusBadge v-if="run" :value="run.status" />
    </div>
    <p v-if="error" class="error">{{ error }}</p>
    <template v-if="run?.metrics">
      <section class="panel">
        <h2>Catálogo sintético</h2>
        <dl class="metrics">
          <div>
            <dt>Precisão</dt>
            <dd>{{ percent(run.metrics.synthetic.precision) }}</dd>
          </div>
          <div>
            <dt>Recuperação</dt>
            <dd>{{ percent(run.metrics.synthetic.recall) }}</dd>
          </div>
          <div>
            <dt>Falsos positivos por hora</dt>
            <dd>{{ run.metrics.synthetic.falsePositivesPerHour ?? '—' }}</dd>
          </div>
          <div>
            <dt>Erro temporal mediano (ms)</dt>
            <dd>
              {{ run.metrics.synthetic.medianAbsoluteTemporalErrorMs ?? '—' }}
            </dd>
          </div>
          <div>
            <dt>Latência média (ms)</dt>
            <dd>{{ run.metrics.synthetic.meanLatencyMs ?? '—' }}</dd>
          </div>
          <div>
            <dt>Cobertura do catálogo</dt>
            <dd>{{ percent(run.metrics.synthetic.catalogCoverage) }}</dd>
          </div>
        </dl>
      </section>
      <section class="panel">
        <h2>Conjunto autorizado</h2>
        <p v-if="!run.metrics.authorized" class="muted">
          Não foi fornecido um conjunto autorizado em datasets/autorizado.
        </p>
        <dl v-else class="metrics">
          <div>
            <dt>Precisão</dt>
            <dd>{{ percent(run.metrics.authorized.precision) }}</dd>
          </div>
          <div>
            <dt>Recuperação</dt>
            <dd>{{ percent(run.metrics.authorized.recall) }}</dd>
          </div>
          <div>
            <dt>Falsos positivos por hora</dt>
            <dd>{{ run.metrics.authorized.falsePositivesPerHour ?? '—' }}</dd>
          </div>
        </dl>
        <h2>Catálogo de produção</h2>
        <dl class="metrics">
          <div>
            <dt>Autorizadas</dt>
            <dd>{{ run.metrics.productionCatalog.authorized }}</dd>
          </div>
          <div>
            <dt>Indexadas</dt>
            <dd>{{ run.metrics.productionCatalog.indexed }}</dd>
          </div>
          <div>
            <dt>Cobertura</dt>
            <dd>{{ percent(run.metrics.productionCatalog.coverage) }}</dd>
          </div>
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
            <tr v-for="item in run.items" :key="item.itemKey">
              <td>{{ item.itemKey }}</td>
              <td>{{ item.label }}</td>
              <td><StatusBadge :value="item.decision" /></td>
              <td class="mono">{{ item.expectedRecordingId || '—' }}</td>
              <td class="mono">{{ item.actualRecordingId || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </main>
</template>

<script setup lang="ts">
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

const user = useSessionUser()
const toast = useToast()
const canWrite = computed(() => user.value?.role !== 'auditor')
const pending = ref(false)
const error = ref('')
const run = ref<Run | null>(null)

function percent(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  return `${Math.round(value * 1000) / 10}%`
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
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}
</script>
