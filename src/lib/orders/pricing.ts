// Desconto em % e serviços não cobrados da OS. Funções puras, usadas no form, na API e no comprovante.

export const roundCents = (value: number): number => Math.round(value * 100) / 100

/** Desconto válido: entre 0 e 100, com no máximo 2 casas. Valor inválido vira 0. */
export function normalizeDiscount(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return roundCents(Math.min(100, n))
}

/** Subtotal com o desconto aplicado, arredondado a centavos. */
export function applyDiscount(subtotal: number, discountPercent: unknown): number {
  const pct = normalizeDiscount(discountPercent)
  return roundCents(subtotal * (1 - pct / 100))
}

/** Valor descontado (positivo), para mostrar a linha "Desconto". */
export function discountAmount(subtotal: number, discountPercent: unknown): number {
  return roundCents(roundCents(subtotal) - applyDiscount(subtotal, discountPercent))
}

/** "10" -> "10%", "12.5" -> "12,5%". */
export function formatDiscountPercent(discountPercent: unknown): string {
  return `${normalizeDiscount(discountPercent).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

/**
 * Subtotal a partir dos itens gravados: cada registro já vem dividido (coberto por pacote a R$ 0,
 * cobrado com o preço), então vale preço x quantidade, exceto os marcados como não cobrados.
 */
export function storedOrderSubtotal(
  services: { price: unknown; quantity: number; notCharged?: boolean | null }[],
  products: { unitPrice: unknown; quantity: number }[] = []
): number {
  const s = services.reduce((sum, i) => (i.notCharged ? sum : sum + Number(i.price) * i.quantity), 0)
  const p = products.reduce((sum, i) => sum + Number(i.unitPrice) * i.quantity, 0)
  return roundCents(s + p)
}
