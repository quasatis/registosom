<template>
  <main class="login">
    <section class="login-brand">
      <div>
        <strong>Registosom</strong>
        <p>Portal de operação do reconhecimento experimental.</p>
      </div>
    </section>
    <section class="login-panel">
      <form @submit.prevent="submit">
        <h1>Iniciar sessão</h1>
        <label
          >Correio electrónico
          <input
            v-model="email"
            type="email"
            autocomplete="username"
            required
          />
        </label>
        <label
          >Palavra-passe
          <input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
          />
        </label>
        <p v-if="error" class="error">{{ error }}</p>
        <button type="submit" :disabled="pending">Entrar</button>
      </form>
    </section>
  </main>
</template>

<script setup lang="ts">
const email = ref('gestor@registosom.local')
const password = ref('')
const error = ref('')
const pending = ref(false)
const toast = useToast()

async function submit() {
  error.value = ''
  pending.value = true
  try {
    const session = await $fetch<{ user: SessionUser }>('/api/v1/sessions', {
      method: 'POST',
      body: { email: email.value, password: password.value },
    })
    useSessionUser().value = session.user
    toast.push('ok', 'Sessão iniciada.')
    await navigateTo('/gravacoes')
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}
</script>
