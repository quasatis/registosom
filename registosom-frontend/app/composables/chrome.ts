export type NavItem = {
  to: string
  label: string
  icon: string
  group: 'painel' | 'operacao' | 'laboratorio'
}

export const navItems: NavItem[] = [
  { to: '/', label: 'Painel', icon: 'dashboard', group: 'painel' },
  {
    to: '/gravacoes',
    label: 'Gravações',
    icon: 'recordings',
    group: 'operacao',
  },
  {
    to: '/importacoes',
    label: 'Importação',
    icon: 'import',
    group: 'operacao',
  },
  {
    to: '/monitorizacao',
    label: 'Monitorização',
    icon: 'monitor',
    group: 'operacao',
  },
  { to: '/passagens', label: 'Passagens', icon: 'airplays', group: 'operacao' },
  {
    to: '/relatorios',
    label: 'Relatórios',
    icon: 'reports',
    group: 'operacao',
  },
  {
    to: '/cenarios',
    label: 'Limiares',
    icon: 'thresholds',
    group: 'laboratorio',
  },
  {
    to: '/avaliacoes',
    label: 'Avaliações',
    icon: 'evaluations',
    group: 'laboratorio',
  },
]

export const roleLabels: Record<SessionUser['role'], string> = {
  administrador: 'Administrador',
  gestor_repertorio: 'Gestor de repertório',
  auditor: 'Auditor',
}

export function useRailCollapsed() {
  return useState('rail-collapsed', () => false)
}

export function useMobileNavOpen() {
  return useState('mobile-nav-open', () => false)
}

export function useCommandPaletteOpen() {
  return useState('command-palette-open', () => false)
}

export function useCanWrite() {
  const user = useSessionUser()
  return computed(() => user.value?.role !== 'auditor')
}

export function luandaToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Luanda',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function luandaClock(now = new Date()) {
  return new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Africa/Luanda',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now)
}

export function dayBounds(value: string) {
  if (!value) return { from: '', to: '' }
  const from = new Date(`${value}T00:00:00+01:00`)
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

export function periodBounds(fromValue: string, toValue: string) {
  const from = new Date(`${fromValue}T00:00:00+01:00`)
  const to = new Date(
    new Date(`${toValue}T00:00:00+01:00`).getTime() + 24 * 60 * 60 * 1000,
  )
  return { from: from.toISOString(), to: to.toISOString() }
}

export function durationLabel(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function percentLabel(value: number | null | undefined) {
  if (value === null || value === undefined) return '—'
  return `${Math.round(value * 1000) / 10}%`
}

export function pageTitle(path: string) {
  if (path === '/') return 'Painel'
  return navItems.find((item) => item.to === path)?.label ?? 'Registosom'
}

export function documentTitle(path: string) {
  const page = path === '/login' ? 'Iniciar sessão' : pageTitle(path)
  return page === 'Registosom' ? 'Registosom' : `${page} · Registosom`
}

export function pageGroup(path: string) {
  if (path === '/') return 'Painel'
  const item = navItems.find((entry) => entry.to === path)
  if (item?.group === 'laboratorio') return 'Laboratório'
  if (item?.group === 'operacao') return 'Operação'
  return 'Portal'
}

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_COOKIE = 'registosom-theme'

export const themeLabels: Record<ThemePreference, string> = {
  system: 'Sistema',
  light: 'Claro',
  dark: 'Escuro',
}

export const themeIcons: Record<ThemePreference, string> = {
  system: 'theme-system',
  light: 'theme-light',
  dark: 'theme-dark',
}

export function parseThemePreference(value: unknown): ThemePreference {
  if (typeof value !== 'string') return 'system'
  const trimmed = value.replace(/^"|"$/g, '')
  if (trimmed === 'light' || trimmed === 'dark' || trimmed === 'system') {
    return trimmed
  }
  return 'system'
}

export function resolveTheme(
  preference: ThemePreference,
  prefersDark: boolean,
): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') return preference
  return prefersDark ? 'dark' : 'light'
}

export function themeColor(theme: ResolvedTheme) {
  return theme === 'dark' ? '#0c141d' : '#eef2f5'
}

export function useThemePreference() {
  const cookie = useCookie<string>(THEME_COOKIE, {
    default: () => 'system',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
  })
  return computed({
    get: () => parseThemePreference(cookie.value),
    set: (value: ThemePreference) => {
      cookie.value = value
    },
  })
}

export function usePrefersDark() {
  return useState('theme-prefers-dark', () => false)
}

export function useResolvedTheme() {
  const preference = useThemePreference()
  const prefersDark = usePrefersDark()
  return computed(() => resolveTheme(preference.value, prefersDark.value))
}

export function applyResolvedTheme(theme: ResolvedTheme) {
  if (!import.meta.client) return
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
}
