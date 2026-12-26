<template>
  <div v-if="user" class="shell">
    <aside class="rail">
      <div class="brand">
        <strong>Registosom</strong>
        <span>Portal de operação</span>
      </div>
      <nav aria-label="Secções">
        <p class="nav-label">Operação</p>
        <NuxtLink to="/gravacoes">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle
              cx="8"
              cy="8"
              r="5.25"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
            />
            <circle cx="8" cy="8" r="1.25" fill="currentColor" />
          </svg>
          Gravações
        </NuxtLink>
        <NuxtLink to="/importacoes">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M8 2.5v7" />
            <path d="M5.5 5 8 2.5 10.5 5" />
            <path d="M3 13.5h10" />
          </svg>
          Importação
        </NuxtLink>
        <NuxtLink to="/monitorizacao">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
          >
            <path d="M2.5 8h2l1.5-3.5L8.5 12 10 8h3.5" />
          </svg>
          Monitorização
        </NuxtLink>
        <NuxtLink to="/passagens">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
          >
            <path d="M3 4.5h10M3 8h10M3 11.5h7" />
          </svg>
          Passagens
        </NuxtLink>
        <NuxtLink to="/relatorios">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M4 2.5h6.5L13 5v8.5H4z" />
            <path d="M10.5 2.5V5H13" />
            <path d="M6 8h5M6 10.5h5" />
          </svg>
          Relatórios
        </NuxtLink>
        <p class="nav-label">Laboratório</p>
        <NuxtLink to="/cenarios">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
          >
            <path d="M3 4h10M3 8h10M3 12h10" />
            <circle cx="6" cy="4" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="10" cy="8" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="7" cy="12" r="1.2" fill="currentColor" stroke="none" />
          </svg>
          Limiares
        </NuxtLink>
        <NuxtLink to="/avaliacoes">
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
          >
            <path d="M3 13V8M8 13V3M13 13V6" />
          </svg>
          Avaliações
        </NuxtLink>
      </nav>
    </aside>
    <div class="workspace">
      <header class="identity">
        <div class="who">
          <span class="name">{{ user.displayName }}</span>
          <span class="role">{{ roleLabel }}</span>
        </div>
        <button class="text" type="button" @click="logout">Sair</button>
      </header>
      <div class="canvas">
        <slot />
      </div>
    </div>
    <ToastStack />
  </div>
  <div v-else class="bleed">
    <slot />
    <ToastStack />
  </div>
</template>

<script setup lang="ts">
const roleLabels: Record<SessionUser['role'], string> = {
  administrador: 'Administrador',
  gestor_repertorio: 'Gestor de repertório',
  auditor: 'Auditor',
}

const user = useSessionUser()
const toast = useToast()
const roleLabel = computed(() =>
  user.value ? roleLabels[user.value.role] : '',
)

async function logout() {
  try {
    await $fetch('/api/v1/sessions', { method: 'DELETE' })
    user.value = null
    toast.push('ok', 'Sessão terminada.')
    await navigateTo('/login')
  } catch (cause) {
    toast.push('error', errorMessage(cause))
  }
}
</script>
