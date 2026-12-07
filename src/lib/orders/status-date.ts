// Data em que a OS entrou no status atual. Função pura.

import type { OrderStatus } from './progress'

/**
 * Usa `statusChangedAt` quando gravado. OS anteriores ao campo (ou que nunca trocaram de
 * status) caem na melhor data conhecida: pagamento, finalização, criação ou última edição.
 */
export function statusSinceDate(order: {
  status: OrderStatus
  createdAt: string
  updatedAt: string
  statusChangedAt?: string | null
  finishedAt?: string | null
  paidAt?: string | null
}): string {
  if (order.statusChangedAt) return order.statusChangedAt
  if (order.status === 'PAID' && order.paidAt) return order.paidAt
  if (order.status === 'FINISHED' && order.finishedAt) return order.finishedAt
  if (order.status === 'RECEIVED') return order.createdAt
  return order.updatedAt
}
