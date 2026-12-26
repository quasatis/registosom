export type SessionUser = {
  id: string
  email: string
  displayName: string
  organisationId: string
  organisationDocumentId: string
  organisationName?: string
  role: 'administrador' | 'gestor_repertorio' | 'auditor'
}

export function useSessionUser() {
  return useState<SessionUser | null>('session-user', () => null)
}

export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'data' in error) {
    const data = (error as { data?: { error?: { message?: string } } }).data
    if (data?.error?.message) return data.error.message
  }
  return 'Não foi possível concluir o pedido.'
}

export function httpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    return error.statusCode
  }
  if ('status' in error && typeof error.status === 'number') {
    return error.status
  }
  return null
}

export function formatLuanda(
  value: string | number | Date | null | undefined,
): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Africa/Luanda',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

export const stateLabels: Record<string, string> = {
  received: 'Recebido',
  validated: 'Validado',
  processing: 'Em processamento',
  indexed: 'Indexado',
  rejected: 'Rejeitado',
  suspended: 'Suspenso',
  accepted: 'Aceite',
  ambiguous: 'Ambíguo',
  unknown: 'Sem correspondência',
  insufficient_signal: 'Sinal insuficiente',
  missing: 'Em falta',
  authorized: 'Autorizada',
  pending: 'Pendente',
  running: 'Em execução',
  succeeded: 'Concluída',
  failed: 'Falhada',
  completed: 'Concluída',
  completed_with_errors: 'Concluída com erros',
  accepted_job: 'Aceite',
  stopped: 'Parada',
  error: 'Erro',
  open: 'Aberta',
  closed: 'Fechada',
  stream: 'Fluxo',
  device: 'Dispositivo',
  browser: 'Microfone',
}

export function labelOf(value: string | null | undefined): string {
  if (!value) return '—'
  return stateLabels[value] ?? value
}

export const errorLabels: Record<string, string> = {
  AUTHORIZATION_MISSING: 'A indexação exige autorização',
  AUTHORIZATION_SUSPENDED: 'A autorização está suspensa',
  NOT_AUTHORIZED: 'Retirada do índice',
  UNDECODABLE_AUDIO: 'Áudio ilegível',
  ORGANISATION_MISMATCH: 'A gravação pertence a outra organização',
}

export function errorLabelOf(value: string | null | undefined): string {
  if (!value) return '—'
  return errorLabels[value] ?? value
}
