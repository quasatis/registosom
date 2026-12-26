<template>
  <div
    v-if="user"
    class="shell"
    :class="{ collapsed: railCollapsed, 'nav-open': mobileNavOpen }"
  >
    <a class="skip-link" href="#conteudo">Saltar para o conteúdo</a>
    <button
      v-if="mobileNavOpen"
      class="nav-backdrop mobile-only"
      type="button"
      aria-label="Fechar navegação"
      @click="mobileNavOpen = false"
    />
    <aside class="rail">
      <div class="brand">
        <RailTooltip text="Registosom" :enabled="railCollapsed">
          <div class="brand-mark" aria-hidden="true">R</div>
        </RailTooltip>
        <div class="brand-copy">
          <strong>Registosom</strong>
          <span>Consola de operação</span>
        </div>
        <button
          class="icon-button mobile-only rail-close"
          type="button"
          aria-label="Fechar navegação"
          @click="mobileNavOpen = false"
        >
          <AppIcon name="close" />
        </button>
      </div>
      <nav aria-label="Secções">
        <p class="nav-label">Painel</p>
        <RailTooltip
          v-for="item in grouped.painel"
          :key="item.to"
          :text="item.label"
          :enabled="railCollapsed"
        >
          <NuxtLink
            class="nav-link"
            :to="item.to"
            :aria-label="item.label"
            @click="mobileNavOpen = false"
          >
            <AppIcon :name="item.icon" />
            <span class="nav-text">{{ item.label }}</span>
          </NuxtLink>
        </RailTooltip>
        <p class="nav-label">Operação</p>
        <RailTooltip
          v-for="item in grouped.operacao"
          :key="item.to"
          :text="item.label"
          :enabled="railCollapsed"
        >
          <NuxtLink
            class="nav-link"
            :to="item.to"
            :aria-label="item.label"
            @click="mobileNavOpen = false"
          >
            <AppIcon :name="item.icon" />
            <span class="nav-text">{{ item.label }}</span>
          </NuxtLink>
        </RailTooltip>
        <p class="nav-label">Laboratório</p>
        <RailTooltip
          v-for="item in grouped.laboratorio"
          :key="item.to"
          :text="item.label"
          :enabled="railCollapsed"
        >
          <NuxtLink
            class="nav-link"
            :to="item.to"
            :aria-label="item.label"
            @click="mobileNavOpen = false"
          >
            <AppIcon :name="item.icon" />
            <span class="nav-text">{{ item.label }}</span>
          </NuxtLink>
        </RailTooltip>
      </nav>
      <div class="rail-foot">
        <RailTooltip
          :text="railCollapsed ? 'Expandir' : 'Recolher'"
          :enabled="railCollapsed"
        >
          <button
            class="rail-toggle desktop-only"
            type="button"
            :aria-pressed="railCollapsed"
            :aria-label="railCollapsed ? 'Expandir' : 'Recolher'"
            @click="toggleRail"
          >
            <AppIcon :name="railCollapsed ? 'expand' : 'collapse'" />
            <span class="rail-foot-copy">{{
              railCollapsed ? 'Expandir' : 'Recolher'
            }}</span>
          </button>
        </RailTooltip>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <div class="topbar-start">
          <button
            class="icon-button mobile-only"
            type="button"
            aria-label="Abrir navegação"
            @click="mobileNavOpen = !mobileNavOpen"
          >
            <AppIcon name="menu" />
          </button>
          <nav class="breadcrumbs" aria-label="Localização">
            <template v-if="route.path !== '/'">
              <span>{{ pageGroup(route.path) }}</span>
              <AppIcon name="chevron" :size="12" />
            </template>
            <strong>{{ pageTitle(route.path) }}</strong>
          </nav>
        </div>
        <div class="topbar-end">
          <button
            class="palette-trigger"
            type="button"
            @click="paletteOpen = true"
          >
            <AppIcon name="search" />
            <span>Pesquisar</span>
            <kbd>Ctrl K</kbd>
          </button>
          <ClientOnly>
            <span class="clock" title="Hora de Luanda">
              <AppIcon name="clock" :size="14" />
              {{ clock }}
            </span>
          </ClientOnly>
          <span class="org-chip" :title="organisationLabel">
            <AppIcon name="building" :size="14" />
            {{ organisationLabel }}
          </span>
          <span v-if="!canWrite" class="audit-chip">Consulta apenas</span>
          <div class="user-menu">
            <button
              class="user-chip"
              type="button"
              :aria-expanded="userMenuOpen"
              @click="userMenuOpen = !userMenuOpen"
            >
              <span class="avatar">{{ initials }}</span>
              <span class="who">
                <span class="name">{{ user.displayName }}</span>
                <span class="role">{{ roleLabel }}</span>
              </span>
            </button>
            <div v-if="userMenuOpen" class="user-dropdown">
              <p>
                <strong>{{ user.displayName }}</strong>
              </p>
              <p class="email">{{ user.email }}</p>
              <p class="muted">{{ roleLabel }}</p>
              <button class="secondary" type="button" @click="logout">
                <AppIcon name="logout" />
                Sair
              </button>
            </div>
          </div>
        </div>
      </header>
      <RouteProgress />
      <div id="conteudo" class="canvas">
        <slot />
      </div>
    </div>
    <CommandPalette />
    <ToastStack />
  </div>
  <div v-else class="bleed">
    <slot />
    <ToastStack />
  </div>
</template>

<script setup lang="ts">
const user = useSessionUser()
const toast = useToast()
const route = useRoute()
const canWrite = useCanWrite()
const railCollapsed = useRailCollapsed()
const mobileNavOpen = useMobileNavOpen()
const paletteOpen = useCommandPaletteOpen()
const userMenuOpen = ref(false)
const clock = ref(luandaClock())

const grouped = {
  painel: navItems.filter((item) => item.group === 'painel'),
  operacao: navItems.filter((item) => item.group === 'operacao'),
  laboratorio: navItems.filter((item) => item.group === 'laboratorio'),
}

const roleLabel = computed(() =>
  user.value ? roleLabels[user.value.role] : '',
)
const organisationLabel = computed(
  () => user.value?.organisationName || 'Organização',
)
const initials = computed(() => {
  const name = user.value?.displayName ?? ''
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
})

function toggleRail() {
  railCollapsed.value = !railCollapsed.value
  if (import.meta.client) {
    localStorage.setItem('registosom-rail', railCollapsed.value ? '1' : '0')
  }
}

async function logout() {
  userMenuOpen.value = false
  try {
    await $fetch('/api/v1/sessions', { method: 'DELETE' })
    user.value = null
    toast.push('ok', 'Sessão terminada.')
    await navigateTo('/login')
  } catch (cause) {
    toast.push('error', errorMessage(cause))
  }
}

function onDocClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.user-menu')) userMenuOpen.value = false
}

let clockTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  railCollapsed.value = localStorage.getItem('registosom-rail') === '1'
  clock.value = luandaClock()
  clockTimer = setInterval(() => {
    clock.value = luandaClock()
  }, 1000)
  document.addEventListener('click', onDocClick)
})

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer)
  document.removeEventListener('click', onDocClick)
})

watch(
  () => route.path,
  () => {
    mobileNavOpen.value = false
    userMenuOpen.value = false
  },
)
</script>
