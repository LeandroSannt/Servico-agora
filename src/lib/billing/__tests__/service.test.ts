import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/lib/asaas/client', () => ({ platformAsaas: () => ({}) }))

import { toBillingInput, toSubscriptionSummary } from '../service'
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

describe('toSubscriptionSummary', () => {
  const company = { id: 'c1', name: 'Empresa', cnpj: '12345678000190', isActive: true }
  const base = { asaasSubscriptionId: 'sub_1', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [], monthlyValue: '99.9', dueDay: 10, cycle: 'QUARTERLY' }

  it('assinatura ativa: hasActiveSubscription true e sem liberação', () => {
    const s = toSubscriptionSummary(company, base, '2026-12-09', 7)
    expect(s.hasActiveSubscription).toBe(true)
    expect(s.accessGrantedUntil).toBeNull()
    expect(s.cycle).toBe('QUARTERLY')
  })
  it('cancelada e bloqueada manualmente: situação BLOQUEADA, mas sem assinatura ativa', () => {
    const sub = { ...base, asaasSubscriptionId: null, canceledAt: new Date('2026-12-01'), manualBlockedAt: new Date('2026-12-02') }
    const s = toSubscriptionSummary(company, sub, '2026-12-09', 7)
    expect(s.situation).toBe('BLOQUEADA')
    expect(s.hasActiveSubscription).toBe(false)
  })
  it('sem linha: sem assinatura ativa', () => {
    expect(toSubscriptionSummary(company, null, '2026-12-09', 7).hasActiveSubscription).toBe(false)
  })
  it('liberação vira YYYY-MM-DD em UTC', () => {
    const sub = { ...base, accessGrantedUntil: new Date('2026-12-20T00:00:00.000Z') }
    expect(toSubscriptionSummary(company, sub, '2026-12-09', 7).accessGrantedUntil).toBe('2026-12-20')
  })
})
