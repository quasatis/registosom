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
            @click="statusFilter = chip.id"
          >
            {{ chip.label }}
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <template v-if="pending">
          <p class="load-status">
            <BusySpinner />
            A carregar…
          </p>
          <SkeletonBlock />
        </template>
        <p v-else-if="error" class="state-line error">{{ error }}</p>
        <EmptyState
          v-else-if="!filtered.length"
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
              v-for="recording in filtered"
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
        <label
          >Estado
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
          >Motivo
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

const chips = [
  { id: 'all', label: 'Todas' },
  { id: 'authorized', label: 'Autorizadas' },
  { id: 'missing', label: 'Em falta' },
  { id: 'suspended', label: 'Suspensas' },
] as const

const route = useRoute()
const user = useSessionUser()
const canWrite = computed(() => user.value?.role !== 'auditor')
const requestFetch = useRequestFetch()
const toast = useToast()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const statusFilter = ref<(typeof chips)[number]['id']>('all')
const {
  data,
  error: loadError,
  status,
  refresh,
} = await useAsyncData('gravacoes-recordings', () =>
  requestFetch<{ data: Recording[] }>('/api/v1/recordings?limit=100'),
)
const recordings = computed(() => data.value?.data ?? [])
const pending = computed(() => status.value === 'pending')
const error = computed(() =>
  loadError.value ? errorMessage(loadError.value) : '',
)
const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return recordings.value.filter((recording) => {
    const matchesStatus =
      statusFilter.value === 'all' ||
      recording.authorizationStatus === statusFilter.value
    const matchesQuery =
      !needle ||
      recording.title.toLowerCase().includes(needle) ||
      recording.artist.toLowerCase().includes(needle)
    return matchesStatus && matchesQuery
  })
})
const countLabel = computed(() => {
  const count = filtered.value.length
  return count === 1 ? '1 registo' : `${count} registos`
})

const selected = ref<Recording | null>(null)
const saving = ref(false)
const saveError = ref('')
const form = reactive({
  authorizationStatus: 'missing' as Recording['authorizationStatus'],
  purpose: '',
  restrictions: '',
  reason: '',
})

watch(
  () => route.query.q,
  (value) => {
    if (typeof value === 'string') query.value = value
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
    await refresh()
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      await refresh()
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
</script>
