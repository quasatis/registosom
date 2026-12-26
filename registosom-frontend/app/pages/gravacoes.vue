<template>
  <main>
    <PageHeader eyebrow="Operação" title="Gravações">
      <template #default>
        A autorização faz-se neste portal. A pontuação do motor, quando existir,
        é um total de votos de alinhamento e não uma probabilidade.
      </template>
      <template #actions>
        <span v-if="!pending && !error">{{ countLabel }}</span>
      </template>
    </PageHeader>
    <p v-if="!canWrite" class="note">Consulta apenas</p>
    <div class="panel">
      <div class="row" style="margin-bottom: 0.8rem">
        <label class="search-field" style="margin: 0">
          <AppIcon name="search" />
          <input
            v-model="query"
            type="search"
            placeholder="Pesquisar título ou artista"
          />
        </label>
        <div class="chip-row">
          <button
            v-for="chip in chips"
            :key="chip.id"
            class="chip"
            :class="{ active: statusFilter === chip.id }"
            type="button"
            @click="setStatus(chip.id)"
          >
            {{ chip.label }}
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <template v-if="pending && !recordings.length">
          <p class="load-status">
            <BusySpinner />
            A carregar…
          </p>
          <SkeletonBlock />
        </template>
        <p v-else-if="error" class="state-line error">{{ error }}</p>
        <EmptyState
          v-else-if="!recordings.length"
          title="Nenhuma gravação"
          description="Ajuste a pesquisa ou importe uma referência."
          icon="recordings"
        />
        <table v-else>
          <thead>
            <tr>
              <th>Título</th>
              <th>Artista</th>
              <th>Autorização</th>
              <th>Finalidade</th>
              <th>Fingerprint</th>
              <th>Actualização</th>
              <th v-if="canWrite">Acção</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="recording in recordings"
              :key="recording.documentId"
              :class="{ clickable: canWrite }"
              @click="canWrite && openForm(recording)"
            >
              <td>
                {{ recording.title }}
                <div class="muted">
                  {{ recording.versionLabel || 'sem versão' }}
                </div>
              </td>
              <td>{{ recording.artist }}</td>
              <td>
                <StatusBadge :value="recording.authorizationStatus" />
                <div v-if="recording.restrictions" class="muted">
                  {{ recording.restrictions }}
                </div>
              </td>
              <td>{{ recording.purpose || '—' }}</td>
              <td>
                <StatusBadge :value="recording.fingerprint?.state" />
                <div v-if="recording.fingerprint?.errorCode" class="muted">
                  {{ errorLabelOf(recording.fingerprint.errorCode) }}
                </div>
              </td>
              <td class="mono">
                {{ formatLuanda(recording.fingerprint?.updatedAt) }}
              </td>
              <td v-if="canWrite">
                <button
                  class="secondary"
                  type="button"
                  @click.stop="openForm(recording)"
                >
                  Alterar
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <TablePagination
          v-if="!error"
          :page="page"
          :page-size="pageSize"
          :total="total"
          :disabled="pending"
          item-label="gravações"
          @update:page="onPage"
          @update:page-size="onPageSize"
        />
      </div>
    </div>
    <SideDrawer
      :open="Boolean(selected)"
      eyebrow="Autorização"
      :title="selected ? selected.title : 'Gravação'"
      :description="selected ? selected.artist : ''"
      @close="selected = null"
    >
      <form id="authorization-form" @submit.prevent="save">
        <p class="required-legend"><RequiredMark /> Campo obrigatório</p>
        <label
          ><span class="field-label">Estado <RequiredMark /></span>
          <select v-model="form.authorizationStatus" required>
            <option value="missing">Em falta</option>
            <option value="authorized">Autorizada</option>
            <option value="suspended">Suspensa</option>
          </select>
        </label>
        <label
          >Finalidade
          <input v-model="form.purpose" maxlength="2000" />
        </label>
        <label
          >Restrições
          <textarea v-model="form.restrictions" maxlength="2000"></textarea>
        </label>
        <label
          ><span class="field-label">Motivo <RequiredMark /></span>
          <textarea
            v-model="form.reason"
            required
            minlength="3"
            maxlength="512"
          ></textarea>
        </label>
        <p v-if="saveError" class="error">{{ saveError }}</p>
      </form>
      <template #footer>
        <button class="secondary" type="button" @click="selected = null">
          Cancelar
        </button>
        <button type="submit" form="authorization-form" :disabled="saving">
          <BusySpinner v-if="saving" quiet />
          {{ saving ? 'A guardar…' : 'Guardar autorização' }}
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
  queryText,
} from '~/composables/pagination'

type Fingerprint = {
  state: string
  errorCode: string | null
  updatedAt: string
}
type Recording = {
  documentId: string
  title: string
  artist: string
  versionLabel: string | null
  authorizationStatus: 'missing' | 'authorized' | 'suspended'
  purpose: string | null
  restrictions: string | null
  fingerprint: Fingerprint | null
}
type RecordingPage = {
  data: Recording[]
  page: number
  limit: number
  total: number
  pageCount: number
}

const chips = [
  { id: 'all', label: 'Todas' },
  { id: 'authorized', label: 'Autorizadas' },
  { id: 'missing', label: 'Em falta' },
  { id: 'suspended', label: 'Suspensas' },
] as const

const route = useRoute()
const router = useRouter()
const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const requestFetch = useRequestFetch()
const toast = useToast()
const query = ref(queryText(route.query.q))
const statusFilter = ref<(typeof chips)[number]['id']>(
  chips.some((chip) => chip.id === route.query.status)
    ? (route.query.status as (typeof chips)[number]['id'])
    : 'all',
)
const page = ref(queryPage(route.query.page))
const pageSize = ref(queryPageSize(route.query.limit))
const recordings = ref<Recording[]>([])
const total = ref(0)
const pending = ref(true)
const error = ref('')
const loaded = ref(false)

const selected = ref<Recording | null>(null)
const saving = ref(false)
const saveError = ref('')
const form = reactive({
  authorizationStatus: 'missing' as Recording['authorizationStatus'],
  purpose: '',
  restrictions: '',
  reason: '',
})

let searchTimer: ReturnType<typeof setTimeout> | null = null
let requestSeq = 0

const countLabel = computed(() => {
  return total.value === 1 ? '1 registo' : `${total.value} registos`
})

async function syncQuery() {
  const next: Record<string, string> = {}
  if (query.value.trim()) next.q = query.value.trim()
  if (statusFilter.value !== 'all') next.status = statusFilter.value
  if (page.value > 1) next.page = String(page.value)
  if (pageSize.value !== DEFAULT_PAGE_SIZE) next.limit = String(pageSize.value)
  await router.replace({ query: next })
}

async function load(quiet = false) {
  const seq = ++requestSeq
  if (!quiet) {
    pending.value = true
    error.value = ''
  }
  try {
    const params = new URLSearchParams({
      page: String(page.value),
      limit: String(pageSize.value),
    })
    if (query.value.trim()) params.set('q', query.value.trim())
    if (statusFilter.value !== 'all') params.set('status', statusFilter.value)
    const payload = await requestFetch<RecordingPage>(
      `/api/v1/recordings?${params}`,
    )
    if (seq !== requestSeq) return
    recordings.value = payload.data
    total.value = payload.total
    page.value = payload.page
    pageSize.value = payload.limit
    error.value = ''
    loaded.value = true
    if (!quiet) await syncQuery()
  } catch (cause) {
    if (seq !== requestSeq) return
    if (!quiet || !loaded.value) error.value = errorMessage(cause)
  } finally {
    if (seq === requestSeq && !quiet) pending.value = false
  }
}

async function setStatus(next: (typeof chips)[number]['id']) {
  if (statusFilter.value === next) return
  statusFilter.value = next
  page.value = 1
  await load()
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

watch(query, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void load()
  }, 250)
})

watch(
  () => route.query.q,
  (value) => {
    const next = queryText(value)
    if (next !== query.value) query.value = next
  },
)

function openForm(recording: Recording) {
  selected.value = recording
  form.authorizationStatus = recording.authorizationStatus
  form.purpose = recording.purpose ?? ''
  form.restrictions = recording.restrictions ?? ''
  form.reason = ''
  saveError.value = ''
}

async function save() {
  if (!selected.value) return
  saving.value = true
  saveError.value = ''
  const documentId = selected.value.documentId
  try {
    await $fetch(`/api/v1/recordings/${documentId}/authorization`, {
      method: 'POST',
      body: {
        authorizationStatus: form.authorizationStatus,
        purpose: form.purpose || undefined,
        restrictions: form.restrictions || undefined,
        reason: form.reason,
      },
    })
    toast.push('ok', 'Autorização guardada.')
    selected.value = null
    await load(true)
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      await load(true)
      const current = recordings.value.find(
        (item) => item.documentId === documentId,
      )
      const state = current?.fingerprint?.state
      if (state === 'indexed' || state === 'rejected' || state === 'suspended')
        break
    }
  } catch (cause) {
    saveError.value = errorMessage(cause)
    toast.push('error', saveError.value)
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  requestSeq += 1
})
</script>
