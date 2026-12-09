import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  payFindFirst: vi.fn(),
  payUpdate: vi.fn(),
  orderFind: vi.fn(),
  markOrderPaid: vi.fn(),
  companyAsaasClient: vi.fn(),
  paymentBlockState: vi.fn(),
  getPayment: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    orderPayment: { findFirst: m.payFindFirst, update: m.payUpdate },
    serviceOrder: { findUnique: m.orderFind },
  },
}))
vi.mock('@/lib/orders/mark-paid', () => ({ markOrderPaid: m.markOrderPaid }))
vi.mock('@/lib/payments/gateway', () => ({ companyAsaasClient: m.companyAsaasClient }))
vi.mock('@/lib/payments/order-charge', () => ({ paymentBlockState: m.paymentBlockState }))

import { orderPaymentDecision, reconcileOrderPayment, syncOrderCharge } from '../reconcile'

const pending = { status: 'PENDING' as const, value: 80 }
const finished = { status: 'FINISHED' as const, totalAmount: 80, paidByOther: false }

describe('orderPaymentDecision', () => {
  it('confirmação em OS finalizada baixa a OS', () => {
    expect(orderPaymentDecision('PAYMENT_CONFIRMED', pending, finished, 80)).toEqual({ status: 'PAID', alert: null, markPaid: true })
  })
  it('cobrança cancelada mas paga, valor diferente do total: baixa com alerta', () => {
    const d = orderPaymentDecision('PAYMENT_RECEIVED', { status: 'CANCELED', value: 80 }, { ...finished, totalAmount: 105.9 }, 80)
    expect(d).toEqual({ status: 'PAID', alert: 'VALOR_DIFERENTE', markPaid: true })
  })
  it('OS já paga por outro meio vira duplicidade, sem baixa', () => {
    const d = orderPaymentDecision('PAYMENT_CONFIRMED', pending, { ...finished, status: 'PAID', paidByOther: true }, 80)
    expect(d).toEqual({ status: 'DUPLICATE', alert: 'DUPLICIDADE', markPaid: false })
  })
  it('pagamento já PAID + PAYMENT_RECEIVED não muda nada', () => {
    expect(orderPaymentDecision('PAYMENT_RECEIVED', { status: 'PAID', value: 80 }, { ...finished, status: 'PAID' }, 80)).toBeNull()
  })
  it('OS reaberta (nem finalizada nem paga) é tratada como finalizada', () => {
    const d = orderPaymentDecision('PAYMENT_CONFIRMED', pending, { ...finished, status: 'IN_PROGRESS' }, 80)
    expect(d).toEqual({ status: 'PAID', alert: null, markPaid: true })
    const d2 = orderPaymentDecision('PAYMENT_CONFIRMED', pending, { ...finished, status: 'IN_PROGRESS', totalAmount: 90 }, 80)
    expect(d2).toEqual({ status: 'PAID', alert: 'VALOR_DIFERENTE', markPaid: true })
  })
  it('estorno e chargeback viram REFUNDED + ESTORNO sem mexer na OS', () => {
    for (const ev of ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']) {
      expect(orderPaymentDecision(ev, { status: 'PAID', value: 80 }, { ...finished, status: 'PAID' }, 80)).toEqual({
        status: 'REFUNDED',
        alert: 'ESTORNO',
        markPaid: false,
      })
    }
  })
  it('PAYMENT_DELETED cancela só cobrança pendente', () => {
    expect(orderPaymentDecision('PAYMENT_DELETED', pending, finished, 80)).toEqual({ status: 'CANCELED', alert: null, markPaid: false })
    expect(orderPaymentDecision('PAYMENT_DELETED', { status: 'PAID', value: 80 }, finished, 80)).toBeNull()
  })
  it('eventos desconhecidos não mudam nada', () => {
    expect(orderPaymentDecision('PAYMENT_CREATED', pending, finished, 80)).toBeNull()
  })
})

function row(over: Record<string, unknown> = {}) {
  return {
    id: 'op1',
    companyId: 'c1',
    orderId: 'o1',
    status: 'PENDING',
    installmentCount: 1,
    openForOrderId: 'o1',
    alert: null,
    paidValue: null,
    paidAt: null,
    ...over,
  }
}
const asaasPay = { id: 'pay_1', customer: 'cus', value: 80, dueDate: '2026-12-12', status: 'CONFIRMED', billingType: 'PIX' }

describe('reconcileOrderPayment', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.payFindFirst.mockResolvedValue(row())
    m.orderFind.mockResolvedValue({ status: 'FINISHED', totalAmount: 80 })
    m.markOrderPaid.mockResolvedValue({ changed: true })
  })

  it('cobrança inexistente ou de outra empresa é ignorada', async () => {
    m.payFindFirst.mockResolvedValueOnce(null)
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).toBe('ignorado')
    m.payFindFirst.mockResolvedValueOnce(row({ companyId: 'c2' }))
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).toBe('ignorado')
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('baixa a OS por Pix e libera a cobrança aberta', async () => {
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', { ...asaasPay, confirmedDate: '2026-12-09' })).toBe('ok')
    const data = m.payUpdate.mock.calls[0][0].data
    expect(data).toMatchObject({ status: 'PAID', openForOrderId: null, alert: null, paidValue: 80 })
    expect(data.paidAt).toBeInstanceOf(Date)
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', { method: 'PIX_ONLINE' })
  })

  it('cartão parcelado grava o total e usa CARTAO_ONLINE', async () => {
    m.payFindFirst.mockResolvedValue(row({ installmentCount: 3 }))
    await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', { ...asaasPay, value: 26.66, billingType: 'CREDIT_CARD', installment: 'ins_1' })
    expect(m.payUpdate.mock.calls[0][0].data.paidValue).toBe(79.98)
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', { method: 'CARTAO_ONLINE' })
  })

  it('OS paga por outro meio: DUPLICATE sem baixa', async () => {
    m.orderFind.mockResolvedValue({ status: 'PAID', totalAmount: 80 })
    await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)
    expect(m.payUpdate.mock.calls[0][0].data).toMatchObject({ status: 'DUPLICATE', alert: 'DUPLICIDADE', openForOrderId: null })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('cobrança já PAID não faz nada', async () => {
    m.payFindFirst.mockResolvedValue(row({ status: 'PAID', openForOrderId: null }))
    m.orderFind.mockResolvedValue({ status: 'PAID', totalAmount: 80 })
    expect(await reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay)).toBe('ok')
    expect(m.payUpdate).not.toHaveBeenCalled()
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('falha na baixa desfaz a cobrança para o Asaas poder reenviar', async () => {
    m.markOrderPaid.mockRejectedValue(new Error('boom'))
    await expect(reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).rejects.toThrow('boom')
    expect(m.payUpdate).toHaveBeenCalledTimes(2)
    expect(m.payUpdate.mock.calls[1][0].data).toMatchObject({ status: 'PENDING', openForOrderId: 'o1' })
  })
})

describe('syncOrderCharge', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.payFindFirst.mockResolvedValue(row({ asaasPaymentId: 'pay_1' }))
    m.orderFind.mockResolvedValue({ status: 'FINISHED', totalAmount: 80 })
    m.markOrderPaid.mockResolvedValue({ changed: true })
    m.companyAsaasClient.mockResolvedValue({ getPayment: m.getPayment })
    m.paymentBlockState.mockResolvedValue({ reason: 'PAGA' })
  })

  it('paga no Asaas: baixa a OS e devolve o estado', async () => {
    m.getPayment.mockResolvedValue({ ...asaasPay, status: 'RECEIVED' })
    const st = await syncOrderCharge('o1')
    expect(m.getPayment).toHaveBeenCalledWith('pay_1')
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', { method: 'PIX_ONLINE' })
    expect(st).toEqual({ reason: 'PAGA' })
  })

  it('ainda pendente: não baixa', async () => {
    m.getPayment.mockResolvedValue({ ...asaasPay, status: 'PENDING' })
    await syncOrderCharge('o1')
    expect(m.markOrderPaid).not.toHaveBeenCalled()
    expect(m.paymentBlockState).toHaveBeenCalledWith('o1')
  })

  it('erro do Asaas só é logado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.getPayment.mockRejectedValue(new Error('down'))
    await expect(syncOrderCharge('o1')).resolves.toEqual({ reason: 'PAGA' })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('sem cobrança aberta só devolve o estado', async () => {
    m.payFindFirst.mockResolvedValue(null)
    await syncOrderCharge('o1')
    expect(m.getPayment).not.toHaveBeenCalled()
  })
})
