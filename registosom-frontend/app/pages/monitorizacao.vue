<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Monitorização"
      description="Cada fonte deve ter o seu próprio fluxo ou dispositivo. A captação recente e a passagem aberta dizem se essa rádio, TV ou local está a tocar uma gravação."
    >
      <template #actions>
        <span class="live-indicator">
          <span class="live-dot" />
          Em directo
        </span>
        <button v-if="canWrite" type="button" @click="openCreate">
          <AppIcon name="plus" />
          Nova fonte
        </button>
      </template>
    </PageHeader>
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <p v-if="micActive" class="note">
      Microfone activo em {{ micSourceName }}. As janelas seguem enquanto esta
      página estiver aberta. Só um microfone pode captar de cada vez.
    </p>
    <div class="panel table-wrap">
      <template v-if="pending && !sources.length">
        <p class="load-status">
          <BusySpinner />
          A carregar…
        </p>
        <SkeletonBlock />
      </template>
      <p v-else-if="loadError" class="state-line error">{{ loadError }}</p>
      <EmptyState
        v-else-if="!sources.length"
        title="Nenhuma fonte"
        description="Crie uma fonte de microfone, fluxo ou dispositivo para começar a captar."
        icon="monitor"
      >
        <button v-if="canWrite" type="button" @click="openCreate">
          Nova fonte
        </button>
      </EmptyState>
      <table v-else>
        <thead>
          <tr>
            <th>Fonte</th>
            <th>Tipo</th>
            <th>Estado</th>
            <th>A tocar</th>
            <th>Última janela</th>
            <th>Acção</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="source in sources" :key="source.id">
            <td>
              <span v-if="source.capturing" class="live-dot" />
              {{ source.name }}
              <div class="muted">{{ source.locator }}</div>
              <div v-if="source.errorMessage" class="muted">
                {{ source.errorMessage }}
              </div>
            </td>
            <td>{{ labelOf(source.kind) }}</td>
            <td>
              <StatusBadge :value="source.status" />
              <div v-if="source.capturing" class="muted">A captar</div>
              <div v-else-if="source.status === 'running'" class="muted">
                Sem janelas recentes
              </div>
            </td>
            <td>
              <template v-if="source.nowPlaying">
                {{ source.nowPlaying.title || source.nowPlaying.recordingDocumentId }}
                <div class="muted">{{ source.nowPlaying.artist || '—' }}</div>
              </template>
              <span v-else-if="source.capturing" class="muted"
                >Nenhuma passagem aberta</span
              >
              <span v-else class="muted">—</span>
            </td>
            <td>
              <span
                v-if="recognizing(source.lastWindow)"
                class="recognize-wait"
              >
                <BusySpinner compact quiet label="A processar" />
                A reconhecer
              </span>
              <StatusBadge
                v-else-if="source.lastWindow?.status === 'failed'"
                value="failed"
              />
              <StatusBadge v-else :value="source.lastWindow?.decision" />
              <div
                v-if="source.lastWindow?.decision === 'accepted'"
                class="muted"
              >
                {{ source.lastWindow.title || source.lastWindow.recordingDocumentId }}
              </div>
              <div
                v-if="source.lastWindow?.status === 'failed' && source.lastWindow.errorMessage"
                class="muted"
              >
                {{ source.lastWindow.errorMessage }}
              </div>
              <div class="muted mono">
                {{ formatLuanda(source.lastWindow?.startedAt) }}
              </div>
            </td>
            <td>
              <div class="row">
                <button
                  v-if="canWrite && source.status !== 'running'"
                  type="button"
                  @click="startSource(source)"
                >
                  Iniciar
                </button>
                <button
                  v-if="canWrite && source.status === 'running'"
                  class="secondary"
                  type="button"
                  @click="stopSource(source)"
                >
                  Parar
                </button>
                <button
                  v-if="canWrite && source.status !== 'running'"
                  class="secondary"
                  type="button"
                  @click="openEdit(source)"
                >
                  Alterar
                </button>
                <button
                  v-if="canWrite && source.status !== 'running' && !source.hasHistory"
                  class="danger"
                  type="button"
                  @click="openDelete(source)"
                >
                  Eliminar
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <TablePagination
        v-if="!loadError"
        :page="page"
        :page-size="pageSize"
        :total="total"
        :disabled="pending"
        item-label="fontes"
        @update:page="onPage"
        @update:page-size="onPageSize"
      />
    </div>
    <SideDrawer
      :open="drawerOpen"
      eyebrow="Monitorização"
      :title="editingId ? 'Alterar fonte' : 'Nova fonte'"
      :description="
        editingId
          ? 'A fonte tem de estar parada. O histórico de passagens mantém-se ligado a esta fonte.'
          : 'O dispositivo é lido pelo captador no computador, não pelo browser.'
      "
      @close="closeDrawer"
    >
      <form id="source-form" @submit.prevent="saveSource">
        <p class="required-legend"><RequiredMark /> Campo obrigatório</p>
        <label
          ><span class="field-label">Nome <RequiredMark /></span>
          <input v-model="form.name" required maxlength="128" />
        </label>
        <label
          ><span class="field-label">Tipo <RequiredMark /></span>
          <select v-model="form.kind" required>
            <option value="browser">Microfone</option>
            <option value="stream">Fluxo</option>
            <option value="device">Dispositivo</option>
          </select>
        </label>
        <label v-if="form.kind !== 'browser'"
          ><span class="field-label"
            >{{ form.kind === 'stream' ? 'URL do fluxo' : 'Nome do dispositivo' }}
            <RequiredMark /></span
          >
          <input v-model="form.locator" required maxlength="1024" />
        </label>
        <p v-if="form.kind === 'device'" class="note">
          O dispositivo é lido pelo captador no computador, não pelo browser.
        </p>
        <p v-if="formError" class="error">{{ formError }}</p>
      </form>
      <template #footer>
        <button class="secondary" type="button" @click="closeDrawer">
          Cancelar
        </button>
        <button type="submit" form="source-form" :disabled="saving">
          <BusySpinner v-if="saving" quiet />
          {{
            saving
              ? editingId
                ? 'A guardar…'
                : 'A criar…'
              : editingId
                ? 'Guardar'
                : 'Criar fonte'
          }}
        </button>
      </template>
    </SideDrawer>
    <SideDrawer
      :open="Boolean(deleting)"
      eyebrow="Monitorização"
      title="Eliminar fonte"
      description="Só é possível eliminar uma fonte parada e sem histórico de captação."
      @close="deleting = null"
    >
      <p v-if="deleting">
        Eliminar <strong>{{ deleting.name }}</strong>? Esta acção não pode ser
        anulada.
      </p>
      <p v-if="formError" class="error">{{ formError }}</p>
      <template #footer>
        <button class="secondary" type="button" @click="deleting = null">
          Cancelar
        </button>
        <button class="danger" type="button" :disabled="saving" @click="deleteSource">
          <BusySpinner v-if="saving" quiet />
          {{ saving ? 'A eliminar…' : 'Eliminar' }}
        </button>
      </template>
    </SideDrawer>
  </main>
</template>

<script setup lang="ts">
import {
  DEFAULT_PAGE_SIZE,
  queryPage,
  queryPageSize,
} from '~/composables/pagination'

type LastWindow = {
  startedAt: string
  status: string
  decision: string | null
  recordingDocumentId: string | null
  title: string | null
  artist: string | null
  errorMessage: string | null
}
type NowPlaying = {
  id: string
  recordingDocumentId: string
  title: string | null
  artist: string | null
  startedAt: string
  endedAt: string
}
type Source = {
  id: string
  name: string
  kind: 'stream' | 'device' | 'browser'
  locator: string
  status: string
  errorMessage: string | null
  capturing: boolean
  hasHistory: boolean
  lastWindow: LastWindow | null
  nowPlaying: NowPlaying | null
}

const route = useRoute()
const router = useRouter()
const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const toast = useToast()
const requestFetch = useRequestFetch()
const pending = ref(true)
const loadError = ref('')
const formError = ref('')
const saving = ref(false)
const drawerOpen = ref(false)
const editingId = ref<string | null>(null)
const deleting = ref<Source | null>(null)
const sources = ref<Source[]>([])
const page = ref(queryPage(route.query.page))
const pageSize = ref(queryPageSize(route.query.limit))
const total = ref(0)
const runningBrowserSource = ref<Source | null>(null)
const micActive = ref(false)
const micSourceId = ref<string | null>(null)
const micSourceName = computed(() => {
  const current = sources.value.find((source) => source.id === micSourceId.value)
  return current?.name || runningBrowserSource.value?.name || 'esta fonte'
})
const form = reactive({
  name: '',
  kind: 'browser' as Source['kind'],
  locator: '',
})

let pollTimer: ReturnType<typeof setInterval> | null = null
let micStop: (() => void) | null = null

async function syncQuery() {
  const query: Record<string, string> = {}
  if (page.value > 1) query.page = String(page.value)
  if (pageSize.value !== DEFAULT_PAGE_SIZE) query.limit = String(pageSize.value)
  await router.replace({ query })
}

async function loadSources(quiet = false) {
  if (!quiet) pending.value = true
  try {
    const params = new URLSearchParams({
      page: String(page.value),
      limit: String(pageSize.value),
    })
    const payload = await requestFetch<{
      data: Source[]
      page: number
      limit: number
      total: number
      runningBrowserSource: Source | null
    }>(`/api/v1/monitor-sources?${params}`)
    sources.value = payload.data
    page.value = payload.page
    pageSize.value = payload.limit
    total.value = payload.total
    runningBrowserSource.value = payload.runningBrowserSource
    loadError.value = ''
    if (micSourceId.value) {
      const current = await requestFetch<Source>(
        `/api/v1/monitor-sources/${micSourceId.value}`,
      )
      if (current.status !== 'running') stopMicrophone()
    }
    if (!quiet) await syncQuery()
  } catch (cause) {
    loadError.value = errorMessage(cause)
  } finally {
    if (!quiet) pending.value = false
  }
}

async function onPage(next: number) {
  page.value = next
  await loadSources()
}

async function onPageSize(next: number) {
  pageSize.value = next
  page.value = 1
  await loadSources()
}

function recognizing(window: LastWindow | null) {
  return Boolean(
    window &&
      !window.decision &&
      (window.status === 'pending' || window.status === 'processing'),
  )
}

function resetForm() {
  form.name = ''
  form.kind = 'browser'
  form.locator = ''
  formError.value = ''
}

function openCreate() {
  editingId.value = null
  resetForm()
  drawerOpen.value = true
}

function openEdit(source: Source) {
  editingId.value = source.id
  form.name = source.name
  form.kind = source.kind
  form.locator = source.kind === 'browser' ? '' : source.locator
  formError.value = ''
  drawerOpen.value = true
}

function closeDrawer() {
  drawerOpen.value = false
  editingId.value = null
}

function openDelete(source: Source) {
  formError.value = ''
  deleting.value = source
}

async function saveSource() {
  saving.value = true
  formError.value = ''
  const body = {
    name: form.name,
    kind: form.kind,
    locator: form.kind === 'browser' ? 'microfone' : form.locator,
  }
  try {
    if (editingId.value) {
      await $fetch(`/api/v1/monitor-sources/${editingId.value}`, {
        method: 'PATCH',
        body,
      })
      toast.push('ok', 'Fonte alterada.')
    } else {
      await $fetch('/api/v1/monitor-sources', {
        method: 'POST',
        body,
      })
      toast.push('ok', 'Fonte criada.')
      page.value = 1
    }
    closeDrawer()
    resetForm()
    await loadSources()
  } catch (cause) {
    formError.value = errorMessage(cause)
    toast.push('error', formError.value)
  } finally {
    saving.value = false
  }
}

async function deleteSource() {
  if (!deleting.value) return
  saving.value = true
  formError.value = ''
  try {
    await $fetch(`/api/v1/monitor-sources/${deleting.value.id}`, {
      method: 'DELETE',
    })
    deleting.value = null
    toast.push('ok', 'Fonte eliminada.')
    if (sources.value.length === 1 && page.value > 1) page.value -= 1
    await loadSources()
  } catch (cause) {
    formError.value = errorMessage(cause)
    toast.push('error', formError.value)
  } finally {
    saving.value = false
  }
}

async function startSource(source: Source) {
  try {
    await $fetch(`/api/v1/monitor-sources/${source.id}/start`, {
      method: 'POST',
      body: {},
    })
    if (source.kind === 'browser') await startMicrophone(source.id)
    toast.push('ok', 'Monitorização iniciada.')
    await loadSources()
  } catch (cause) {
    toast.push('error', errorMessage(cause))
  }
}

async function stopSource(source: Source) {
  try {
    if (source.kind === 'browser' && micSourceId.value === source.id)
      stopMicrophone()
    await $fetch(`/api/v1/monitor-sources/${source.id}/stop`, {
      method: 'POST',
      body: {},
    })
    toast.push('ok', 'Monitorização parada.')
    await loadSources()
  } catch (cause) {
    toast.push('error', errorMessage(cause))
  }
}

async function startMicrophone(sourceId: string) {
  stopMicrophone()
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const context = new AudioContext()
  try {
    await context.audioWorklet.addModule('/pcm-capture-processor.js')
  } catch (cause) {
    stream.getTracks().forEach((track) => track.stop())
    void context.close()
    throw cause
  }
  const input = context.createMediaStreamSource(stream)
  const processor = new AudioWorkletNode(context, 'pcm-capture')
  const chunks: Float32Array[] = []
  let collected = 0
  const windowSamples = Math.round(context.sampleRate * 10)
  const hopSamples = Math.round(context.sampleRate * 2)
  let sinceHop = 0
  let sending = false
  micSourceId.value = sourceId

  processor.port.onmessage = (event: MessageEvent<Float32Array>) => {
    if (micSourceId.value !== sourceId) return
    const samples = event.data
    chunks.push(samples)
    collected += samples.length
    sinceHop += samples.length
    while (collected > windowSamples && chunks.length) {
      const extra = collected - windowSamples
      if (chunks[0].length <= extra) {
        collected -= chunks[0].length
        chunks.shift()
      } else {
        chunks[0] = chunks[0].subarray(extra)
        collected -= extra
      }
    }
    if (sinceHop < hopSamples || collected < windowSamples || sending) return
    sinceHop = 0
    const pcm = flatten(chunks, windowSamples)
    const ended = new Date()
    const started = new Date(ended.getTime() - 10000)
    sending = true
    const body = new FormData()
    body.set('startedAt', started.toISOString())
    body.set('endedAt', ended.toISOString())
    body.set(
      'audio',
      new Blob([encodeWav(pcm, context.sampleRate)], { type: 'audio/wav' }),
      'janela.wav',
    )
    void $fetch(`/api/v1/monitor-sources/${sourceId}/windows`, {
      method: 'POST',
      body,
      headers: { 'idempotency-key': `${sourceId}:${started.toISOString()}` },
    })
      .catch((cause) => {
        if (httpStatus(cause) === 409) {
          stopMicrophone()
          toast.push('warn', errorMessage(cause))
          void loadSources()
          return
        }
        toast.push('error', errorMessage(cause))
      })
      .finally(() => {
        sending = false
      })
  }

  const mute = context.createGain()
  mute.gain.value = 0
  input.connect(processor)
  processor.connect(mute)
  mute.connect(context.destination)
  micActive.value = true
  micStop = () => {
    processor.port.onmessage = null
    processor.disconnect()
    mute.disconnect()
    input.disconnect()
    stream.getTracks().forEach((track) => track.stop())
    void context.close()
    micActive.value = false
    micStop = null
    micSourceId.value = null
  }
}

function stopMicrophone() {
  micStop?.()
}

function flatten(chunks: Float32Array[], length: number) {
  const out = new Float32Array(length)
  let offset = 0
  for (const chunk of chunks) {
    const take = Math.min(chunk.length, length - offset)
    out.set(chunk.subarray(0, take), offset)
    offset += take
    if (offset >= length) break
  }
  return out
}

function encodeWav(samples: Float32Array, sampleRate: number) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  writeString(view, 0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeString(view, 8, 'WAVE')
  writeString(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeString(view, 36, 'data')
  view.setUint32(40, samples.length * 2, true)
  let offset = 44
  for (const sample of samples) {
    const clipped = Math.max(-1, Math.min(1, sample))
    view.setInt16(
      offset,
      clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff,
      true,
    )
    offset += 2
  }
  return buffer
}

function writeString(view: DataView, offset: number, value: string) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index))
  }
}

onMounted(async () => {
  await loadSources()
  pollTimer = setInterval(() => {
    void loadSources(true)
  }, 2000)
  const runningMic = runningBrowserSource.value
  if (runningMic && canWrite.value) {
    try {
      await startMicrophone(runningMic.id)
    } catch (cause) {
      toast.push('error', errorMessage(cause))
    }
  }
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  stopMicrophone()
})
</script>
