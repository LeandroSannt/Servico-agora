import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn() }))

import { companyBilling, isBillingSituation } from '../company-billing'

describe('companyBilling', () => {
  const company = { id: 'c1', name: 'Empresa', cnpj: '12345678000190', isActive: true }

  it('sem assinatura: SEM_ASSINATURA, sem valor', () => {
    expect(companyBilling(company, null, '2026-12-09', 7)).toEqual({
      situation: 'SEM_ASSINATURA',
      blocked: false,
      monthlyValue: null,
      cycle: null,
      nextDueDate: null,
      overdueDays: 0,
    })
  })

  it('assinatura com fatura vencida há 14 dias: bloqueada, com valor e ciclo', () => {
    const sub = {
      asaasSubscriptionId: 'sub_1',
      canceledAt: null,
      manualBlockedAt: null,
      accessGrantedUntil: null,
      monthlyValue: '269.9',
      dueDay: 15,
      cycle: 'QUARTERLY',
      invoices: [{ status: 'OVERDUE' as const, dueDate: new Date('2026-11-25T00:00:00.000Z'), asaasSubscriptionId: 'sub_1' }],
    }
    expect(companyBilling(company, sub, '2026-12-09', 7)).toMatchObject({
      situation: 'BLOQUEADA',
      blocked: true,
      monthlyValue: 269.9,
      cycle: 'QUARTERLY',
      overdueDays: 14,
    })
  })

  it('isBillingSituation aceita só as situações conhecidas', () => {
    expect(isBillingSituation('ATRASADA')).toBe(true)
    expect(isBillingSituation('QUALQUER')).toBe(false)
  })
})
