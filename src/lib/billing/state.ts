import { addDays } from './dates'

export type BillingSituation = 'SEM_ASSINATURA' | 'EM_DIA' | 'ATRASADA' | 'BLOQUEADA' | 'CANCELADA'

export interface BillingInput {
  hasSubscription: boolean // tem asaasSubscriptionId
  canceled: boolean
  manualBlocked: boolean
  accessGrantedUntil: string | null // último dia liberado, inclusive
  oldestOverdueDueDate: string | null // vencimento mais antigo entre faturas OVERDUE
}

export interface BillingState {
  situation: BillingSituation
  blocked: boolean
  blockReason: 'MANUAL' | 'OVERDUE' | null
  blockDate: string | null // primeiro dia bloqueado por atraso, quando há fatura vencida
}

export function billingState(input: BillingInput, today: string, grace: number): BillingState {
  if (input.manualBlocked) {
    return { situation: 'BLOQUEADA', blocked: true, blockReason: 'MANUAL', blockDate: null }
  }
  if (input.canceled) {
    return { situation: 'CANCELADA', blocked: false, blockReason: null, blockDate: null }
  }
  if (!input.hasSubscription) {
    return { situation: 'SEM_ASSINATURA', blocked: false, blockReason: null, blockDate: null }
  }
  if (!input.oldestOverdueDueDate) {
    return { situation: 'EM_DIA', blocked: false, blockReason: null, blockDate: null }
  }

  const blockDate = addDays(input.oldestOverdueDueDate, grace + 1)
  const granted = input.accessGrantedUntil !== null && input.accessGrantedUntil >= today
  if (granted || today < blockDate) {
    return { situation: 'ATRASADA', blocked: false, blockReason: null, blockDate }
  }
  return { situation: 'BLOQUEADA', blocked: true, blockReason: 'OVERDUE', blockDate }
}
