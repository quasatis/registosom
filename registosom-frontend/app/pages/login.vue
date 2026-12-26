<template>
  <main class="login">
    <section class="login-brand">
      <div>
        <div class="brand-mark" aria-hidden="true">R</div>
        <strong>Registosom</strong>
        <p>
          Consola de operação do reconhecimento acústico. Autorização,
          monitorização e relatórios de utilização no mesmo portal.
        </p>
      </div>
      <div class="login-meta">
        <span>Ambiente experimental</span>
        <span>Fuso de apresentação: Africa/Luanda</span>
        <span>A pontuação do motor não é uma probabilidade</span>
      </div>
    </section>
    <section class="login-panel">
      <form @submit.prevent="submit">
        <p class="eyebrow">Acesso ao portal</p>
        <h1>Iniciar sessão</h1>
        <p class="lede">Use a conta da sua organização.</p>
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
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button type="submit" :disabled="pending">
          <BusySpinner v-if="pending" quiet />
          {{ pending ? 'A entrar…' : 'Entrar' }}
        </button>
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
    await navigateTo('/')
  } catch (cause) {
    error.value = errorMessage(cause)
    toast.push('error', error.value)
  } finally {
    pending.value = false
  }
}
</script>
