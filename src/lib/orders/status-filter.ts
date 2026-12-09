export const ORDER_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'PAUSED', 'FINISHED', 'PAID'] as const
export type OrderStatusValue = (typeof ORDER_STATUSES)[number]

/** Filtro com que a listagem de OS abre: as que ainda estão na bancada */
export const OPEN_STATUS_FILTER = 'RECEIVED,IN_PROGRESS'

/**
 * Lê o ?status= da listagem: um status ou vários separados por vírgula.
 * Sem filtro devolve undefined (todas). Valores desconhecidos são descartados; se nada
 * sobrar, devolve lista vazia, para não mostrar tudo quando o filtro veio errado.
 */
export function parseStatusFilter(raw: string | null | undefined): OrderStatusValue[] | undefined {
  if (!raw?.trim()) return undefined
  const valid = new Set<string>(ORDER_STATUSES)
  const picked = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is OrderStatusValue => valid.has(s))
  return Array.from(new Set(picked))
}
