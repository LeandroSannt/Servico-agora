import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/asaas/client', () => ({ platformAsaas: () => ({}) }))

import { toBillingInput } from '../service'
import { billingState } from '../state'

describe('toBillingInput', () => {
  it('sem linha = sem assinatura', () => {
    expect(toBillingInput(null)).toEqual({ hasSubscription: false, canceled: false, manualBlocked: false, accessGrantedUntil: null, oldestOverdueDueDate: null })
  })
  it('pega o vencimento mais antigo entre as vencidas e ignora as demais situações', () => {
    const sub = { asaasSubscriptionId: 'sub_1', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [
      { status: 'OVERDUE' as const, dueDate: new Date('2026-12-10'), asaasSubscriptionId: 'sub_1' },
      { status: 'OVERDUE' as const, dueDate: new Date('2026-11-10'), asaasSubscriptionId: 'sub_1' },
      { status: 'PAID' as const, dueDate: new Date('2026-10-10'), asaasSubscriptionId: 'sub_1' },
      { status: 'PENDING' as const, dueDate: new Date('2027-01-10'), asaasSubscriptionId: 'sub_1' },
    ] }
    expect(toBillingInput(sub).oldestOverdueDueDate).toBe('2026-11-10')
  })
  it('paga só a mais nova: a mais antiga continua valendo', () => {
    const sub = { asaasSubscriptionId: 'sub_1', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [
      { status: 'PAID' as const, dueDate: new Date('2026-12-10'), asaasSubscriptionId: 'sub_1' },
      { status: 'OVERDUE' as const, dueDate: new Date('2026-11-10'), asaasSubscriptionId: 'sub_1' },
    ] }
    expect(billingState(toBillingInput(sub), '2026-12-20', 7)).toMatchObject({ blocked: true, blockReason: 'OVERDUE' })
  })
  it('linha só com cliente (criação que falhou no meio) é sem assinatura', () => {
    expect(toBillingInput({ asaasSubscriptionId: null, canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [] }).hasSubscription).toBe(false)
  })
  it('fatura vencida de assinatura anterior não conta', () => {
    const sub = { asaasSubscriptionId: 'sub_2', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [
      { status: 'OVERDUE' as const, dueDate: new Date('2026-10-10'), asaasSubscriptionId: 'sub_1' },
      { status: 'OVERDUE' as const, dueDate: new Date('2026-11-10'), asaasSubscriptionId: null },
    ] }
    expect(toBillingInput(sub).oldestOverdueDueDate).toBeNull()
    expect(billingState(toBillingInput(sub), '2026-12-20', 7)).toMatchObject({ situation: 'EM_DIA', blocked: false })
  })
})
