import { timingSafeEqual } from 'crypto'
import type { InvoiceStatus } from '@prisma/client'
import type { AsaasPayment } from '@/lib/asaas/types'

/** Compara o token do cabeçalho com o segredo em tempo constante. Segredo vazio → false. */
export function isValidWebhookToken(received: string | null, expected: string | undefined): boolean {
  if (!expected || !received) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export interface InvoiceChange {
  status: InvoiceStatus
  paidAt: Date | null
}

/**
 * Situação que a fatura passa a ter por causa do evento.
 * null = evento que não muda a fatura. current = situação atual no banco (null se ainda não existe).
 */
export function invoiceChange(
  event: string,
  payment: AsaasPayment,
  current: InvoiceStatus | null,
  now: Date
): InvoiceChange | null {
  // Fatura paga só muda com estorno (eventos atrasados não a desfazem)
  if (current === 'PAID') {
    return event === 'PAYMENT_REFUNDED' ? { status: 'REFUNDED', paidAt: null } : null
  }
  switch (event) {
    case 'PAYMENT_CREATED':
      // Evento atrasado não pode rebaixar uma fatura já conhecida (ex.: vencida → pendente)
      return current === null ? { status: 'PENDING', paidAt: null } : null
    case 'PAYMENT_RESTORED':
      return { status: 'PENDING', paidAt: null }
    case 'PAYMENT_UPDATED': {
      // Mudança de vencimento/valor: reflete a situação atual da cobrança. Cancelada e estornada
      // só mudam pelos próprios eventos.
      if (current === 'CANCELED' || current === 'REFUNDED') return null
      const status = invoiceStatusFromPayment(payment.status)
      return { status, paidAt: status === 'PAID' ? now : null }
    }
    case 'PAYMENT_CONFIRMED':
    case 'PAYMENT_RECEIVED':
      return { status: 'PAID', paidAt: now }
    case 'PAYMENT_OVERDUE':
      return { status: 'OVERDUE', paidAt: null }
    case 'PAYMENT_DELETED':
      return { status: 'CANCELED', paidAt: null }
    case 'PAYMENT_REFUNDED':
      return { status: 'REFUNDED', paidAt: null }
    default:
      // Eventos desconhecidos não mudam a situação
      return null
  }
}

/** Traduz o status da cobrança no Asaas para a situação da fatura local. */
export function invoiceStatusFromPayment(status: string): InvoiceStatus {
  if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(status)) return 'PAID'
  if (status === 'OVERDUE') return 'OVERDUE'
  if (status === 'REFUNDED') return 'REFUNDED'
  return 'PENDING'
}
