export type ToastTone = 'ok' | 'warn' | 'error'

export type Toast = {
  id: string
  tone: ToastTone
  message: string
}

const dismissAfterMs = 5000

export function useToast() {
  const toasts = useState<Toast[]>('toasts', () => [])

  function dismiss(id: string) {
    toasts.value = toasts.value.filter((toast) => toast.id !== id)
  }

  function push(tone: ToastTone, message: string) {
    const id = crypto.randomUUID()
    toasts.value = [...toasts.value, { id, tone, message }]
    if (import.meta.client) {
      setTimeout(() => dismiss(id), dismissAfterMs)
    }
    return id
  }

  return { toasts, push, dismiss }
}
