// Previsão de retirada da OS: estado do alerta, regra de alteração e paginação da listagem.
// Funções puras (sem Prisma).

/** "Retirada próxima" a partir de 2 horas antes do horário previsto. */
export const PICKUP_SOON_MS = 2 * 60 * 60 * 1000

export type PickupState = 'none' | 'scheduled' | 'soon' | 'overdue'

/**
 * Estado da retirada para a listagem. OS paga (cliente já retirou) ou sem previsão não alerta.
 * Atrasada só depois do instante previsto; no próprio instante ainda é "próxima".
 */
export function pickupState(
  order: { status: string; pickupAt?: string | Date | null },
  now: Date
): PickupState {
  if (order.status === 'PAID' || !order.pickupAt) return 'none'
  const diff = new Date(order.pickupAt).getTime() - now.getTime()
  if (diff < 0) return 'overdue'
  if (diff <= PICKUP_SOON_MS) return 'soon'
  return 'scheduled'
}

export type PickupChangeDecision =
  | { kind: 'noop' }
  | { kind: 'apply'; reason: string | null }
  | { kind: 'error'; message: string }

/**
 * Definir a previsão pela primeira vez não pede motivo; alterar uma previsão existente exige.
 * O mesmo horário não gera alteração.
 */
export function decidePickupChange(
  previous: Date | null,
  next: Date,
  reason: string | undefined
): PickupChangeDecision {
  if (!previous) return { kind: 'apply', reason: null }
  if (previous.getTime() === next.getTime()) return { kind: 'noop' }
  const trimmed = reason?.trim() ?? ''
  if (!trimmed) return { kind: 'error', message: 'Informe o motivo da alteração' }
  return { kind: 'apply', reason: trimmed }
}

/**
 * Página de `limit` itens sobre duas listas emendadas (a primeira com `firstTotal` itens):
 * quanto pular e pegar de cada uma.
 */
export function pagedSegments(
  page: number,
  limit: number,
  firstTotal: number
): { first: { skip: number; take: number }; second: { skip: number; take: number } } {
  const offset = (page - 1) * limit
  const firstTake = Math.max(0, Math.min(limit, firstTotal - offset))
  return {
    first: { skip: Math.min(offset, firstTotal), take: firstTake },
    second: { skip: Math.max(0, offset - firstTotal), take: limit - firstTake },
  }
}
