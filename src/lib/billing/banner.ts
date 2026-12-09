// Textos da faixa e da página de assinatura pendente (puro, sem dependências).

/** 'YYYY-MM-DD' → 'DD/MM/AAAA', sem passar por Date (evita deslocar o dia por fuso). */
export function formatBillingDate(date: string): string {
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y}`
}

/** Texto da faixa de fatura em atraso; null quando a faixa não deve aparecer. */
export function overdueBannerText(
  status: {
    situation: string
    blocked: boolean
    blockDate: string | null
    isCompanyAdmin: boolean
    accessGrantedUntil?: string | null
    today?: string
  }
): string | null {
  if (status.blocked || status.situation !== 'ATRASADA' || !status.isCompanyAdmin || !status.blockDate) return null
  // Data de bloqueio já passou: só uma liberação temporária mantém o acesso
  if (status.today && status.blockDate <= status.today) {
    if (!status.accessGrantedUntil) return 'Fatura em atraso.'
    return `Fatura em atraso. Acesso liberado temporariamente até ${formatBillingDate(status.accessGrantedUntil)}.`
  }
  return `Fatura em atraso. O acesso será bloqueado em ${formatBillingDate(status.blockDate)}.`
}

/** Mensagem da página "Acesso suspenso" quando não há fatura para pagar. */
export function suspendedMessage(isCompanyAdmin: boolean, blockReason: 'MANUAL' | 'OVERDUE' | null): string {
  if (!isCompanyAdmin) return 'Fale com o administrador da sua empresa.'
  return blockReason === 'MANUAL' ? 'Entre em contato com o suporte.' : 'Não encontramos uma fatura em aberto. Entre em contato com o suporte.'
}
