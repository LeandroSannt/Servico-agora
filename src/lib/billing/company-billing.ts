// Situação da assinatura de cada empresa na lista de Empresas (super admin).

import type { InvoiceStatus, Prisma } from '@prisma/client'
import type { BillingSituation } from './state'
import { toSubscriptionSummary } from './service'

export const BILLING_SITUATIONS: BillingSituation[] = ['SEM_ASSINATURA', 'EM_DIA', 'ATRASADA', 'BLOQUEADA', 'CANCELADA']

export function isBillingSituation(value: string): value is BillingSituation {
  return (BILLING_SITUATIONS as string[]).includes(value)
}

const OPEN_STATUSES: InvoiceStatus[] = ['OVERDUE', 'PENDING']

/** `include` do Prisma com o necessário para calcular a situação (faturas em aberto). */
export const companyBillingInclude = {
  subscription: { include: { invoices: { where: { status: { in: OPEN_STATUSES } } } } },
} satisfies Prisma.CompanyInclude

export interface CompanyBilling {
  situation: BillingSituation
  blocked: boolean
  monthlyValue: number | null
  cycle: string | null
  nextDueDate: string | null
  overdueDays: number
}

/** Resumo enxuto para a linha da empresa. */
export function companyBilling(
  company: Parameters<typeof toSubscriptionSummary>[0],
  sub: Parameters<typeof toSubscriptionSummary>[1],
  today: string,
  grace: number
): CompanyBilling {
  const s = toSubscriptionSummary(company, sub, today, grace)
  return {
    situation: s.situation,
    blocked: s.blocked,
    monthlyValue: s.monthlyValue,
    cycle: s.cycle,
    nextDueDate: s.nextDueDate,
    overdueDays: s.overdueDays,
  }
}
