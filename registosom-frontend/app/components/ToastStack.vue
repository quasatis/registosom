<template>
  <div class="toasts" aria-live="polite">
    <p
      v-for="toast in toasts"
      :key="toast.id"
      class="toast"
      :class="toast.tone"
      role="status"
    >
      <span>{{ toast.message }}</span>
      <button type="button" @click="dismiss(toast.id)">Fechar</button>
    </p>
  </div>
</template>

<script setup lang="ts">
const { toasts, dismiss } = useToast()
</script>
