export default defineNuxtPlugin({
  name: 'theme',
  enforce: 'pre',
  setup() {
    const preference = useThemePreference()
    const prefersDark = usePrefersDark()
    const resolved = useResolvedTheme()

    if (!import.meta.client) return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    prefersDark.value = media.matches
    applyResolvedTheme(resolved.value)

    const onChange = (event: MediaQueryListEvent) => {
      prefersDark.value = event.matches
    }
    media.addEventListener('change', onChange)

    watch([preference, prefersDark], () => {
      applyResolvedTheme(resolved.value)
    })
  },
})
