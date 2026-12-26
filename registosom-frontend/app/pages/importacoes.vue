<template>
  <main>
    <PageHeader
      eyebrow="Operação"
      title="Importação"
      description="Um ficheiro inválido não transforma o lote num sucesso. Reenviar a mesma chave não cria outra gravação."
    />
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <div class="steps">
      <div class="step">
        <strong>1. Amostra</strong>
        <span>Ficheiro de áudio da referência</span>
      </div>
      <div class="step">
        <strong>2. Gravação</strong>
        <span>Existente ou nova no repertório</span>
      </div>
      <div class="step">
        <strong>3. Controlo</strong>
        <span>Ficheiro inválido e chave de idempotência</span>
      </div>
    </div>
    <form class="panel" @submit.prevent="submit">
      <p class="required-legend"><RequiredMark /> Campo obrigatório</p>
      <fieldset>
        <legend>Amostra</legend>
        <FileDrop
          label="Ficheiro de áudio da amostra"
          hint="Largue um WAV ou escolha no disco"
          accept="audio/*,.wav"
          :file-name="audio?.name"
          :disabled="!canWrite"
          required
          @change="audio = $event"
        />
      </fieldset>
      <fieldset>
        <legend>Gravação</legend>
        <label
          >Gravação existente
          <select v-model="recordingId" :disabled="!canWrite">
            <option value="">Criar gravação nova</option>
            <option
              v-for="recording in recordings"
              :key="recording.documentId"
              :value="recording.documentId"
            >
              {{ recording.title }} — {{ recording.artist }}
            </option>
          </select>
        </label>
        <div v-if="!recordingId" class="grid-2">
          <label
            ><span class="field-label">Título <RequiredMark /></span>
            <input v-model="title" required :disabled="!canWrite" />
          </label>
          <label
            ><span class="field-label">Artista <RequiredMark /></span>
            <input v-model="artist" required :disabled="!canWrite" />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Controlo</legend>
        <div class="grid-2">
          <FileDrop
            label="Ficheiro inválido de controlo"
            hint="Opcional. Serve para provar que o lote não fica sucesso total."
            :file-name="invalid?.name"
            :disabled="!canWrite"
            @change="invalid = $event"
          />
          <label
            ><span class="field-label">Chave de idempotência <RequiredMark /></span>
            <input
              v-model="idempotencyKey"
              class="mono"
              required
              :disabled="!canWrite"
            />
          </label>
        </div>
      </fieldset>
      <p v-if="error" class="error">{{ error }}</p>
      <div class="form-actions">
        <div class="row">
          <button
            class="secondary"
            type="button"
            :disabled="pending || !lastForm || !canWrite"
            @click="resend"
          >
            Reenviar o mesmo lote
          </button>
          <button
            class="secondary"
            type="button"
            :disabled="!canWrite"
            @click="newKey"
          >
            Nova chave
          </button>
        </div>
        <button type="submit" :disabled="pending || !canWrite">
          <BusySpinner v-if="pending" quiet />
          {{ pending ? 'A enviar…' : 'Enviar' }}
        </button>
      </div>
    </form>
    <section v-if="batch" class="panel">
      <div class="section-head">
        <h2>Estado do lote</h2>
        <StatusBadge :value="batch.status" />
      </div>
      <p v-if="!batch.completed" class="process-strip" role="status">
        <BusySpinner quiet label="A processar" />
        Lote em processamento
      </p>
      <div class="timeline">
        <div class="timeline-item">
          <div>
            <strong
              >Lote {{ batch.completed ? 'concluído' : 'em curso' }}</strong
            >
            <div class="muted mono">{{ batch.id }}</div>
          </div>
          <StatusBadge :value="batch.status" />
        </div>
      </div>
      <div class="table-wrap" style="margin-top: 0.85rem">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Estado</th>
              <th>Erro</th>
              <th>Gravação</th>
              <th>Reutilizado</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in itemPage.data" :key="item.itemKey">
              <td>{{ item.filename }}</td>
              <td><StatusBadge :value="item.status" /></td>
              <td>{{ item.errorMessage || errorLabelOf(item.errorCode) }}</td>
              <td class="mono">{{ item.recordingDocumentId || '—' }}</td>
              <td>{{ item.reused ? 'Sim' : 'Não' }}</td>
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
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import {
  DEFAULT_PAGE_SIZE,
  LOOKUP_LIMIT,
  slicePage,
} from '~/composables/pagination'

type Recording = { documentId: string; title: string; artist: string }
type ImportItem = {
  itemKey: string
  filename: string
  status: string
  errorCode: string | null
  errorMessage: string | null
  recordingDocumentId: string | null
  reused: boolean
}
type ImportBatch = {
  id: string
  status: string
  completed: boolean
  items: ImportItem[]
}

const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const recordingId = ref('')
const title = ref('Amostra importada')
const artist = ref('Artista piloto')
const audio = ref<File | null>(null)
const invalid = ref<File | null>(null)
const idempotencyKey = useState('importacoes-idempotency-key', () =>
  crypto.randomUUID(),
)
const pending = ref(false)
const error = ref('')
const batch = ref<ImportBatch | null>(null)
const lastForm = ref<FormData | null>(null)
const itemPageNumber = ref(1)
const itemPageSize = ref(DEFAULT_PAGE_SIZE)
const requestFetch = useRequestFetch()
const toast = useToast()
const itemPage = computed(() =>
  slicePage(batch.value?.items ?? [], itemPageNumber.value, itemPageSize.value),
)

onBeforeRouteLeave(() => {
  clearNuxtState('importacoes-idempotency-key')
})

const { data: recordingList } = await useAsyncData(
  'importacoes-recordings',
  async () => {
    try {
      const listed = await requestFetch<{ data: Recording[] }>(
        `/api/v1/recordings?limit=${LOOKUP_LIMIT}`,
      )
      return listed.data
    } catch {
      return []
    }
  },
)
const recordings = computed(() => recordingList.value ?? [])

function newKey() {
  idempotencyKey.value = crypto.randomUUID()
  lastForm.value = null
}

function onItemPageSize(next: number) {
  itemPageSize.value = next
  itemPageNumber.value = 1
}

function buildForm() {
  if (!audio.value) throw new Error('Escolha o ficheiro de áudio.')
  const items = [
    {
      itemKey: 'audio',
      filename: audio.value.name,
      recordingDocumentId: recordingId.value || undefined,
      title: recordingId.value ? undefined : title.value,
      artist: recordingId.value ? undefined : artist.value,
      origin: 'laboratório',
      versionLabel: 'estúdio',
    },
  ]
  const form = new FormData()
  form.set(audio.value.name, audio.value, audio.value.name)
  if (invalid.value) {
    items.push({
      itemKey: 'invalido',
      filename: invalid.value.name,
      title: 'Ficheiro inválido',
      artist: 'Controlo',
      origin: 'laboratório',
      versionLabel: 'controlo',
      recordingDocumentId: undefined,
    })
    form.set(invalid.value.name, invalid.value, invalid.value.name)
  }
  form.set('manifest', JSON.stringify({ items }))
  return form
}

async function send(form: FormData, key: string) {
  pending.value = true
  error.value = ''
  try {
    const accepted = await $fetch<ImportBatch>('/api/v1/reference-imports', {
      method: 'POST',
      body: form,
      headers: { 'idempotency-key': key },
    })
    batch.value = accepted
    itemPageNumber.value = 1
    toast.push('ok', 'Lote aceite.')
    for (
      let attempt = 0;
      attempt < 40 && !batch.value.completed;
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      batch.value = await $fetch<ImportBatch>(
        `/api/v1/reference-imports/${accepted.id}`,
      )
    }
    if (batch.value.status === 'completed_with_errors') {
      toast.push('warn', 'Importação concluída com erros.')
    } else if (batch.value.status === 'failed') {
      toast.push('error', 'Importação falhada.')
    } else if (batch.value.completed) {
      toast.push('ok', 'Importação concluída.')
    }
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}

async function submit() {
  try {
    lastForm.value = buildForm()
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : 'Formulário incompleto.'
    return
  }
  await send(lastForm.value, idempotencyKey.value)
}

async function resend() {
  if (!lastForm.value) return
  await send(lastForm.value, idempotencyKey.value)
}
</script>
