<template>
  <main>
    <PageHeader eyebrow="Painel" title="Operação de hoje">
      <template #default>
        Visão da organização para o dia em Luanda. Sem captação não prova
        ausência de música.
      </template>
      <template #actions>
        <span class="live-indicator">
          <span class="live-dot" />
          Actualização automática
        </span>
      </template>
    </PageHeader>

    <p v-if="error" class="error">{{ error }}</p>
    <div v-if="pending && !loaded" class="panel">
      <p class="load-status">
        <BusySpinner />
        A carregar…
      </p>
      <SkeletonBlock :rows="6" />
    </div>
    <template v-else>
      <dl class="metric-grid panel">
        <MetricTile label="Gravações" :value="recordingTotal" />
        <MetricTile
          label="Autorizadas"
          :value="authorizedCount"
          tone="success"
        />
        <MetricTile
          label="Em falta"
          :value="missingCount"
          :tone="missingCount ? 'warning' : undefined"
        />
        <MetricTile
          label="Fontes em execução"
          :value="runningCount"
          :tone="runningCount ? 'info' : undefined"
        />
        <MetricTile label="Passagens de hoje" :value="todayPlays" />
        <MetricTile
          label="Cobertura de hoje"
          :value="percentLabel(todayCoverage)"
        />
      </dl>

      <div class="shortcut-grid" style="margin-bottom: 0.9rem">
        <NuxtLink class="shortcut-card" to="/importacoes">
          <AppIcon name="import" />
          <strong>Importar referência</strong>
          <span class="muted">Enviar áudio e acompanhar o lote</span>
        </NuxtLink>
        <NuxtLink class="shortcut-card" to="/monitorizacao">
          <AppIcon name="monitor" />
          <strong>Monitorizar fontes</strong>
          <span class="muted">Iniciar ou parar a captação</span>
        </NuxtLink>
        <NuxtLink class="shortcut-card" to="/relatorios">
          <AppIcon name="reports" />
          <strong>Relatório de utilização</strong>
          <span class="muted">Cobertura, passagens e exportação</span>
        </NuxtLink>
      </div>

      <div class="dash-grid">
        <section class="panel table-wrap">
          <div class="section-head">
            <h2>Passagens recentes</h2>
            <NuxtLink to="/passagens">Ver todas</NuxtLink>
          </div>
          <EmptyState
            v-if="!airplays.length"
            title="Nenhuma passagem hoje"
            description="As passagens aparecem depois de duas janelas aceites seguidas da mesma gravação."
            icon="airplays"
          />
          <table v-else>
            <thead>
              <tr>
                <th>Fonte</th>
                <th>Gravação</th>
                <th>Início</th>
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
                <td><StatusBadge :value="airplay.status" /></td>
              </tr>
            </tbody>
          </table>
        </section>

        <div>
          <section class="panel">
            <div class="section-head">
              <h2>Fontes</h2>
              <NuxtLink to="/monitorizacao">Gerir</NuxtLink>
            </div>
            <EmptyState
              v-if="!sources.length"
              title="Nenhuma fonte"
              description="Crie uma fonte de microfone, fluxo ou dispositivo."
              icon="monitor"
            />
            <div v-else class="source-strip">
              <div
                v-for="source in sources"
                :key="source.id"
                class="source-card"
              >
                <div>
                  <strong>
                    <span v-if="source.capturing" class="live-dot" />
                    {{ source.name }}
                  </strong>
                  <div class="muted">
                    {{ labelOf(source.kind) }}
                    <template v-if="source.capturing"> · A captar</template>
                    <template v-else-if="source.status === 'running'">
                      · Sem janelas recentes</template
                    >
                  </div>
                  <div v-if="source.nowPlaying">
                    {{ source.nowPlaying.title || source.nowPlaying.recordingDocumentId }}
                    <div class="muted">{{ source.nowPlaying.artist || '—' }}</div>
                  </div>
                  <div v-else-if="source.capturing" class="muted">
                    Nenhuma passagem aberta
                  </div>
                </div>
                <StatusBadge :value="source.status" />
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="section-head">
              <h2>Atenção</h2>
            </div>
            <EmptyState
              v-if="!attention.length"
              title="Nada pendente"
              description="Não há autorizações em falta nem fingerprints com erro."
              icon="check"
            />
            <div v-else class="attention-list">
              <NuxtLink
                v-for="item in attention"
                :key="item.id"
                class="attention-item"
                :to="item.to"
              >
                <div>
                  <strong>{{ item.title }}</strong>
                  <div class="muted">{{ item.detail }}</div>
                </div>
                <AppIcon name="chevron" />
              </NuxtLink>
            </div>
          </section>
        </div>
      </div>
    </template>
  </main>
</template>

<script setup lang="ts">
import { LOOKUP_LIMIT } from '~/composables/pagination'

type Fingerprint = { state: string; errorCode: string | null }
type Recording = {
  documentId: string
  title: string
  artist: string
  authorizationStatus: string
  fingerprint: Fingerprint | null
}
type Source = {
  id: string
  name: string
  kind: string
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
  status: string
}

const requestFetch = useRequestFetch()
const pending = ref(true)
const loaded = ref(false)
const error = ref('')
const recordings = ref<Recording[]>([])
const sources = ref<Source[]>([])
const airplays = ref<Airplay[]>([])
const recordingTotal = ref(0)
const authorizedCount = ref(0)
const missingCount = ref(0)
const runningCount = ref(0)
const todayPlays = ref(0)
const todayCoverage = ref<number | null>(null)
const attention = computed(() => {
  const items: Array<{
    id: string
    title: string
    detail: string
    to: string
  }> = []
  for (const recording of recordings.value) {
    if (recording.authorizationStatus === 'missing') {
      items.push({
        id: `auth-${recording.documentId}`,
        title: recording.title,
        detail: 'Autorização em falta',
        to: `/gravacoes?q=${encodeURIComponent(recording.title)}`,
      })
    }
    if (recording.fingerprint?.errorCode) {
      items.push({
        id: `fp-${recording.documentId}`,
        title: recording.title,
        detail: `Fingerprint: ${errorLabelOf(recording.fingerprint.errorCode)}`,
        to: `/gravacoes?q=${encodeURIComponent(recording.title)}`,
      })
    }
  }
  return items.slice(0, 6)
})

async function load() {
  try {
    const today = luandaToday()
    const bounds = dayBounds(today)
    const reportQuery = new URLSearchParams({
      from: bounds.from,
      to: bounds.to,
      limit: '8',
    })
    const airplayQuery = new URLSearchParams({
      from: bounds.from,
      to: bounds.to,
      limit: '8',
    })
    const [recordingPayload, sourcePayload, airplayPayload, reportPayload] =
      await Promise.all([
        requestFetch<{
          data: Recording[]
          total: number
          counts: { authorized: number; missing: number }
        }>(`/api/v1/recordings?limit=${LOOKUP_LIMIT}`),
        requestFetch<{
          data: Source[]
          counts: { running: number }
        }>(`/api/v1/monitor-sources?limit=${LOOKUP_LIMIT}`),
        requestFetch<{ data: Airplay[]; total: number }>(
          `/api/v1/airplays?${airplayQuery}`,
        ),
        requestFetch<{
          coverage: { ratio: number }
          plays: { count: number }
        }>(`/api/v1/usage-reports?${reportQuery}`),
      ])
    recordings.value = recordingPayload.data
    recordingTotal.value = recordingPayload.total
    authorizedCount.value = recordingPayload.counts.authorized
    missingCount.value = recordingPayload.counts.missing
    sources.value = sourcePayload.data
    runningCount.value = sourcePayload.counts.running
    airplays.value = airplayPayload.data
    todayPlays.value = reportPayload.plays.count
    todayCoverage.value = reportPayload.coverage.ratio
    error.value = ''
    loaded.value = true
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    pending.value = false
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  await load()
  pollTimer = setInterval(() => {
    void load()
  }, 5000)
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>
