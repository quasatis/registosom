export default defineNuxtRouteMiddleware(async (to) => {
  const current = useSessionUser()
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  try {
    const session = await $fetch<{ user: SessionUser }>('/api/v1/sessions', {
      headers,
    })
    current.value = session.user
  } catch {
    current.value = null
  }
  if (!current.value && to.path !== '/login') return navigateTo('/login')
  if (current.value && to.path === '/login') return navigateTo('/gravacoes')
})
