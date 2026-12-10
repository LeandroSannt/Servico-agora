import { describe, it, expect } from 'vitest'
import { billingState, type BillingInput } from '../state'

const base: BillingInput = {
  hasSubscription: true,
  canceled: false,
  manualBlocked: false,
  accessGrantedUntil: null,
  oldestOverdueDueDate: null,
}

describe('billingState', () => {
  it('sem assinatura nunca bloqueia', () => {
    expect(billingState({ ...base, hasSubscription: false }, '2026-12-20', 7))
      .toEqual({ situation: 'SEM_ASSINATURA', blocked: false, blockReason: null, blockDate: null })
  })
  it('em dia quando não há fatura vencida', () => {
    expect(billingState(base, '2026-12-20', 7).situation).toBe('EM_DIA')
  })
  it('atrasada dentro da tolerância: último dia de acesso é vencimento + 7', () => {
    const s = billingState({ ...base, oldestOverdueDueDate: '2026-12-10' }, '2026-12-17', 7)
    expect(s).toEqual({ situation: 'ATRASADA', blocked: false, blockReason: null, blockDate: '2026-12-18' })
  })
  it('bloqueada no dia seguinte ao fim da tolerância', () => {
    const s = billingState({ ...base, oldestOverdueDueDate: '2026-12-10' }, '2026-12-18', 7)
    expect(s).toEqual({ situation: 'BLOQUEADA', blocked: true, blockReason: 'OVERDUE', blockDate: '2026-12-18' })
  })
  it('liberação manual válida suspende o bloqueio por atraso (inclusive no próprio dia)', () => {
    const input = { ...base, oldestOverdueDueDate: '2026-12-01', accessGrantedUntil: '2026-12-20' }
    expect(billingState(input, '2026-12-20', 7)).toMatchObject({ situation: 'ATRASADA', blocked: false, blockDate: '2026-12-09' })
    expect(billingState(input, '2026-12-21', 7)).toMatchObject({ situation: 'BLOQUEADA', blocked: true })
  })
  it('bloqueio manual vence liberação, pagamento em dia e falta de assinatura', () => {
    for (const extra of [{}, { accessGrantedUntil: '2027-01-01' }, { hasSubscription: false }, { canceled: true }]) {
      expect(billingState({ ...base, manualBlocked: true, ...extra }, '2026-12-20', 7))
        .toMatchObject({ situation: 'BLOQUEADA', blocked: true, blockReason: 'MANUAL' })
    }
  })
  it('cancelada não bloqueia mesmo com fatura vencida antiga', () => {
    expect(billingState({ ...base, canceled: true, oldestOverdueDueDate: '2026-10-10' }, '2026-12-20', 7))
      .toEqual({ situation: 'CANCELADA', blocked: false, blockReason: null, blockDate: null })
  })
})
