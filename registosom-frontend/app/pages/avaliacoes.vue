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
