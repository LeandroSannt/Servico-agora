export type AsaasBillingType = 'UNDEFINED' | 'BOLETO' | 'PIX' | 'CREDIT_CARD'

/** Ciclos que a plataforma usa (o Asaas tem outros, como WEEKLY, que não oferecemos). */
export const SUBSCRIPTION_CYCLES = ['MONTHLY', 'QUARTERLY', 'SEMIANNUALLY', 'YEARLY'] as const
export type SubscriptionCycle = (typeof SUBSCRIPTION_CYCLES)[number]

export interface AsaasPayment {
  id: string
  customer: string
  subscription?: string | null
  value: number
  dueDate: string // YYYY-MM-DD
  status: string // PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...
  invoiceUrl?: string | null
  paymentDate?: string | null
  externalReference?: string | null
  installment?: string | null
  billingType?: string
}

export interface AsaasWebhookPayload {
  id: string
  event: string
  payment?: AsaasPayment
}

export class AsaasError extends Error {
  status: number
  messages: string[]

  constructor(status: number, messages: string[]) {
    super(messages.length ? messages.join('; ') : `Erro do Asaas (HTTP ${status})`)
    this.name = 'AsaasError'
    this.status = status
    this.messages = messages
  }
}
