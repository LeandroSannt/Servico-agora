import { describe, it, expect } from 'vitest'
import { invoiceChange, isValidWebhookToken } from '../webhook'

const p = { id: 'pay_1', customer: 'cus_1', subscription: 'sub_1', value: 100, dueDate: '2026-12-10', status: 'PENDING' }
const now = new Date('2026-12-11T12:00:00Z')

describe('invoiceChange', () => {
  it('pagamento confirma a fatura', () => {
    expect(invoiceChange('PAYMENT_CONFIRMED', p, 'PENDING', now)).toEqual({ status: 'PAID', paidAt: now })
    expect(invoiceChange('PAYMENT_RECEIVED', p, 'OVERDUE', now)).toEqual({ status: 'PAID', paidAt: now })
  })
  it('evento atrasado não desfaz fatura paga', () => {
    for (const e of ['PAYMENT_OVERDUE', 'PAYMENT_CREATED', 'PAYMENT_RESTORED', 'PAYMENT_DELETED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED'])
      expect(invoiceChange(e, p, 'PAID', now)).toBeNull()
  })
  it('estorno desfaz fatura paga', () => {
    expect(invoiceChange('PAYMENT_REFUNDED', p, 'PAID', now)).toEqual({ status: 'REFUNDED', paidAt: null })
  })
  it('vencida e excluída', () => {
    expect(invoiceChange('PAYMENT_OVERDUE', p, 'PENDING', now)).toEqual({ status: 'OVERDUE', paidAt: null })
    expect(invoiceChange('PAYMENT_DELETED', p, 'OVERDUE', now)).toEqual({ status: 'CANCELED', paidAt: null })
  })
  it('fatura nova nasce com a situação do evento', () => {
    expect(invoiceChange('PAYMENT_CREATED', p, null, now)).toEqual({ status: 'PENDING', paidAt: null })
    expect(invoiceChange('PAYMENT_OVERDUE', p, null, now)).toEqual({ status: 'OVERDUE', paidAt: null })
  })
  it('CREATED atrasado não rebaixa fatura já conhecida', () => {
    for (const cur of ['OVERDUE', 'PENDING', 'CANCELED', 'REFUNDED'] as const)
      expect(invoiceChange('PAYMENT_CREATED', p, cur, now)).toBeNull()
  })
  it('UPDATED reflete o status da cobrança (vencimento movido para o futuro tira de vencida)', () => {
    expect(invoiceChange('PAYMENT_UPDATED', p, 'OVERDUE', now)).toEqual({ status: 'PENDING', paidAt: null })
    expect(invoiceChange('PAYMENT_UPDATED', { ...p, status: 'OVERDUE' }, 'PENDING', now)).toEqual({ status: 'OVERDUE', paidAt: null })
    expect(invoiceChange('PAYMENT_UPDATED', { ...p, status: 'RECEIVED' }, 'OVERDUE', now)).toEqual({ status: 'PAID', paidAt: now })
  })
  it('UPDATED não mexe em cancelada, estornada nem paga', () => {
    for (const cur of ['CANCELED', 'REFUNDED', 'PAID'] as const)
      expect(invoiceChange('PAYMENT_UPDATED', p, cur, now)).toBeNull()
  })
  it('restaurar e confirmar sobre estados não pagos', () => {
    expect(invoiceChange('PAYMENT_RESTORED', p, 'CANCELED', now)).toEqual({ status: 'PENDING', paidAt: null })
    expect(invoiceChange('PAYMENT_CONFIRMED', p, 'REFUNDED', now)).toEqual({ status: 'PAID', paidAt: now })
  })
  it('evento desconhecido é ignorado', () => {
    expect(invoiceChange('PAYMENT_ANTICIPATED', p, 'PENDING', now)).toBeNull()
  })
})

describe('isValidWebhookToken', () => {
  it('igual passa; diferente, vazio ou sem segredo configurado não passa', () => {
    expect(isValidWebhookToken('abc', 'abc')).toBe(true)
    expect(isValidWebhookToken('abd', 'abc')).toBe(false)
    expect(isValidWebhookToken('abcd', 'abc')).toBe(false)
    expect(isValidWebhookToken(null, 'abc')).toBe(false)
    expect(isValidWebhookToken('', '')).toBe(false)
    expect(isValidWebhookToken('abc', undefined)).toBe(false)
  })
})
