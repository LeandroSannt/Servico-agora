/** Quais OS aparecem no topo do painel do cliente como "na oficina". Lógica pura, testável. */

/** OS finalizada (pronta para retirar) segue no topo por este prazo; depois fica só no histórico. */
export const READY_VISIBLE_DAYS = 7

export function isActiveForClient(order: { status: string; finishedAt: Date | null }, now: Date): boolean {
  if (order.status === 'RECEIVED' || order.status === 'IN_PROGRESS' || order.status === 'PAUSED') return true
  if (order.status !== 'FINISHED' || !order.finishedAt) return false
  return now.getTime() - order.finishedAt.getTime() <= READY_VISIBLE_DAYS * 24 * 60 * 60 * 1000
}
