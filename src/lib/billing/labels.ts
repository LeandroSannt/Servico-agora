// Rótulos, cores e formatação da assinatura das empresas na tela do super admin (puro, sem dependências).

export const SITUATION_LABELS: Record<string, string> = {
  SEM_ASSINATURA: 'Sem assinatura',
  EM_DIA: 'Em dia',
  ATRASADA: 'Atrasada',
  BLOQUEADA: 'Bloqueada',
  CANCELADA: 'Cancelada',
}

export const BILLING_TYPE_LABELS: Record<string, string> = {
  UNDEFINED: 'Boleto ou Pix',
  CREDIT_CARD: 'Cartão de crédito',
}

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente',
  PAID: 'Paga',
  OVERDUE: 'Vencida',
  CANCELED: 'Cancelada',
  REFUNDED: 'Estornada',
}

/**
 * Fatura cujo link de pagamento o admin manda para a empresa: a mais antiga em aberto
 * (pendente ou vencida) que tem link. Sem nenhuma, null.
 */
export function invoiceToShare<T extends { status: string; dueDate: string; invoiceUrl: string | null }>(
  invoices: T[]
): T | null {
  const open = invoices
    .filter((i) => (i.status === 'PENDING' || i.status === 'OVERDUE') && !!i.invoiceUrl)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  return open[0] ?? null
}

export const CYCLE_LABELS: Record<string, string> = {
  MONTHLY: 'Mensal',
  QUARTERLY: 'Trimestral',
  SEMIANNUALLY: 'Semestral',
  YEARLY: 'Anual',
}

export function cycleLabel(cycle: string): string {
  return CYCLE_LABELS[cycle] ?? cycle
}

/** "R$ 269,90 / trimestral" */
export function formatValueWithCycle(value: number, cycle: string): string {
  return `${formatBRL(value)} / ${cycleLabel(cycle).toLowerCase()}`
}

const GRAY = 'bg-gray-100 text-gray-800'

const SITUATION_CLASSES: Record<string, string> = {
  EM_DIA: 'bg-green-100 text-green-800',
  ATRASADA: 'bg-amber-100 text-amber-900',
  BLOQUEADA: 'bg-red-100 text-red-800',
  CANCELADA: GRAY,
  SEM_ASSINATURA: GRAY,
}

const INVOICE_CLASSES: Record<string, string> = {
  PAID: 'bg-green-100 text-green-800',
  PENDING: 'bg-blue-100 text-blue-800',
  OVERDUE: 'bg-red-100 text-red-800',
  CANCELED: GRAY,
  REFUNDED: GRAY,
}

export function situationLabel(situation: string): string {
  return SITUATION_LABELS[situation] ?? situation
}

export function situationBadgeClass(situation: string): string {
  return SITUATION_CLASSES[situation] ?? GRAY
}

export function billingTypeLabel(type: string): string {
  return BILLING_TYPE_LABELS[type] ?? type
}

export function invoiceStatusLabel(status: string): string {
  return INVOICE_STATUS_LABELS[status] ?? status
}

export function invoiceBadgeClass(status: string): string {
  return INVOICE_CLASSES[status] ?? GRAY
}

export function blockReasonLabel(reason: string | null): string | null {
  if (reason === 'MANUAL') return 'Bloqueio manual'
  if (reason === 'OVERDUE') return 'Fatura em atraso'
  return null
}

/** Valor em reais no formato pt-BR (R$ 1.234,56). */
export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

/** Converte o texto digitado ("1.234,56", "99,9" ou "99.90") em número; NaN se não for número. */
/**
 * Máscara de reais enquanto digita: os dígitos entram pela direita, como centavos.
 * "5" → "R$ 0,05"; "26990" → "R$ 269,90"; "123456" → "R$ 1.234,56"; sem dígitos → "".
 */
export function maskMoneyInput(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 11)
  if (!digits) return ''
  const padded = digits.padStart(3, '0')
  const reais = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `R$ ${reais},${padded.slice(-2)}`
}

export function parseMoneyInput(text: string): number {
  const t = text.trim().replace(/^R\$\s*/, '')
  if (!t) return NaN
  // Com vírgula: ponto é separador de milhar. Sem vírgula: ponto é decimal.
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  if (!/^\d+(\.\d+)?$/.test(normalized)) return NaN
  return Number(normalized)
}

/** Mensagem de erro a mostrar no modal, a partir do erro do axios. */
export function apiErrorMessage(error: unknown): string {
  const res = (error as { response?: { status?: number; data?: { error?: string; details?: unknown } } })?.response
  if (!res) return 'Não foi possível concluir a operação. Tente novamente.'
  const data = res.data ?? {}
  if (res.status === 502) {
    const details = Array.isArray(data.details) ? data.details.map(String) : []
    return details.length > 0 ? `Erro no Asaas: ${details.join('; ')}` : 'Erro no Asaas'
  }
  if (res.status === 400 && Array.isArray(data.details)) {
    const first = data.details[0] as { message?: string } | undefined
    if (first?.message) return first.message
  }
  return data.error || 'Não foi possível concluir a operação.'
}
