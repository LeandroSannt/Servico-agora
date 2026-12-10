import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  payFindFirst: vi.fn(),
  payUpdateMany: vi.fn(),
  orderFind: vi.fn(),
  markOrderPaid: vi.fn(),
  companyAsaasClient: vi.fn(),
  paymentBlockState: vi.fn(),
  cancelOpenCharge: vi.fn(),
  getPayment: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    orderPayment: { findFirst: m.payFindFirst, updateMany: m.payUpdateMany },
    serviceOrder: { findUnique: m.orderFind },
  },
}))
vi.mock('@/lib/orders/mark-paid', () => ({ markOrderPaid: m.markOrderPaid }))
vi.mock('@/lib/payments/gateway', () => ({ companyAsaasClient: m.companyAsaasClient }))
vi.mock('@/lib/payments/order-charge', async (orig) => ({
  ...(await orig<typeof import('@/lib/payments/order-charge')>()),
  paymentBlockState: m.paymentBlockState,
  cancelOpenCharge: m.cancelOpenCharge,
}))

import { orderPaymentDecision, reconcileOrderPayment, syncOrderCharge } from '../reconcile'
import { AsaasError } from '@/lib/asaas/types'

const pending = { status: 'PENDING' as const, value: 80 }
const finished = { status: 'FINISHED' as const, expectedValue: 80, paidByOther: false }

describe('orderPaymentDecision', () => {
  it('confirmação em OS finalizada baixa a OS', () => {
    expect(orderPaymentDecision('PAYMENT_CONFIRMED', pending, finished, 80)).toEqual({ status: 'PAID', alert: null, markPaid: true })
  })
  it('cobrança cancelada mas paga, valor diferente do total: baixa com alerta', () => {
    const d = orderPaymentDecision('PAYMENT_RECEIVED', { status: 'CANCELED', value: 80 }, { ...finished, expectedValue: 105.9 }, 80)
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
    const d2 = orderPaymentDecision('PAYMENT_CONFIRMED', pending, { ...finished, status: 'IN_PROGRESS', expectedValue: 90 }, 80)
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
    value: 80,
    installmentCount: 1,
    openForOrderId: 'o1',
    alert: null,
    paidValue: null,
    paidAt: null,
    ...over,
  }
}
const asaasPay = { id: 'pay_1', customer: 'cus', value: 80, dueDate: '2026-12-12', status: 'CONFIRMED', billingType: 'PIX' }

type Row = ReturnType<typeof row>
type Db = { row: Row; order: { status: string; totalAmount: number } }

// Banco em memória: updateMany respeita o status do where; markOrderPaid baixa só uma vez e
// desfaz a baixa se o onPaid falhar (como a transação real)
function fakeDb(rowOver: Record<string, unknown> = {}): Db {
  const db: Db = { row: row(rowOver), order: { status: 'FINISHED', totalAmount: 80 } }
  const updateMany = async ({ where, data }: { where: { id: string; status?: string }; data: Record<string, unknown> }) => {
    if (where.id !== db.row.id || (where.status && where.status !== db.row.status)) return { count: 0 }
    Object.assign(db.row, data)
    return { count: 1 }
  }
  m.payFindFirst.mockImplementation(async () => ({ ...db.row }))
  m.orderFind.mockImplementation(async () => ({ ...db.order }))
  m.payUpdateMany.mockImplementation(updateMany)
  m.markOrderPaid.mockImplementation(async (_id: string, opts: { onPaid?: (tx: unknown) => Promise<void> }) => {
    if (db.order.status === 'PAID') return { changed: false }
    const before = db.order.status
    db.order.status = 'PAID'
    try {
      await opts.onPaid?.({ orderPayment: { updateMany } })
    } catch (e) {
      db.order.status = before
      throw e
    }
    return { changed: true }
  })
  return db
}

describe('reconcileOrderPayment', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.cancelOpenCharge.mockResolvedValue(undefined)
  })

  it('cobrança inexistente ou de outra empresa é ignorada', async () => {
    fakeDb()
    m.payFindFirst.mockResolvedValueOnce(null)
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).toBe('ignorado')
    m.payFindFirst.mockResolvedValueOnce(row({ companyId: 'c2' }))
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).toBe('ignorado')
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('baixa a OS por Pix com a data do Asaas e grava a cobrança na mesma transação', async () => {
    const db = fakeDb()
    expect(await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', { ...asaasPay, confirmedDate: '2026-12-09' })).toBe('ok')
    expect(db.row).toMatchObject({ status: 'PAID', openForOrderId: null, alert: null, paidValue: 80 })
    expect(db.row.paidAt).toEqual(new Date('2026-12-09T12:00:00-03:00'))
    expect(m.markOrderPaid).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({ method: 'PIX_ONLINE', now: new Date('2026-12-09T12:00:00-03:00'), onPaid: expect.any(Function) })
    )
    // A cobrança era a aberta: não há outra para cancelar
    expect(m.cancelOpenCharge).not.toHaveBeenCalled()
  })

  it('cartão parcelado grava o valor da cobrança inteira e usa CARTAO_ONLINE', async () => {
    const db = fakeDb({ installmentCount: 3 })
    await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', { ...asaasPay, value: 26.66, billingType: 'CREDIT_CARD', installment: 'ins_1' })
    expect(db.row).toMatchObject({ status: 'PAID', paidValue: 80, alert: null })
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', expect.objectContaining({ method: 'CARTAO_ONLINE' }))
  })

  it('OS paga por outro meio: DUPLICATE sem baixa', async () => {
    const db = fakeDb()
    db.order.status = 'PAID'
    await reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)
    expect(db.row).toMatchObject({ status: 'DUPLICATE', alert: 'DUPLICIDADE', openForOrderId: null })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('cobrança já PAID não faz nada', async () => {
    const db = fakeDb({ status: 'PAID', openForOrderId: null })
    db.order.status = 'PAID'
    expect(await reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay)).toBe('ok')
    expect(m.payUpdateMany).not.toHaveBeenCalled()
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('falha na baixa deixa a cobrança PENDING para o Asaas poder reenviar', async () => {
    const db = fakeDb()
    m.markOrderPaid.mockRejectedValue(new Error('boom'))
    await expect(reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay)).rejects.toThrow('boom')
    expect(db.row).toMatchObject({ status: 'PENDING', openForOrderId: 'o1' })
    expect(m.payUpdateMany).not.toHaveBeenCalled()
  })

  it('webhook e sincronização ao mesmo tempo: uma única baixa, sem DUPLICATE', async () => {
    const db = fakeDb({ asaasPaymentId: 'pay_1' })
    m.companyAsaasClient.mockResolvedValue({ getPayment: m.getPayment })
    m.getPayment.mockResolvedValue({ ...asaasPay, status: 'RECEIVED' })
    m.paymentBlockState.mockResolvedValue({ reason: 'PAGA' })

    // O webhook lê a cobrança PENDING e só lê a OS depois que a sincronização terminou
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const realOrderFind = m.orderFind.getMockImplementation()!
    m.orderFind.mockImplementationOnce(async (...args: unknown[]) => {
      await gate
      return realOrderFind(...args)
    })
    const webhook = reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay)
    await syncOrderCharge('o1')
    release()
    await webhook

    expect(db.row).toMatchObject({ status: 'PAID', alert: null })
    const results = await Promise.all(m.markOrderPaid.mock.results.map((r) => r.value))
    expect(results.filter((r) => r.changed)).toHaveLength(1)
  })

  it('duas confirmações lendo tudo antes de gravar: a segunda não vira DUPLICATE', async () => {
    const db = fakeDb()
    await Promise.all([
      reconcileOrderPayment('c1', 'PAYMENT_CONFIRMED', asaasPay),
      reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay),
    ])
    expect(db.row).toMatchObject({ status: 'PAID', alert: null })
    expect(db.order.status).toBe('PAID')
  })

  it('baixa por cobrança antiga (já cancelada) cancela a cobrança que ainda está aberta', async () => {
    const db = fakeDb({ status: 'CANCELED', openForOrderId: null })
    await reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay)
    expect(db.row.status).toBe('PAID')
    expect(m.cancelOpenCharge).toHaveBeenCalledWith('o1')
  })

  it('falha ao cancelar a cobrança aberta é só logada', async () => {
    fakeDb({ status: 'CANCELED', openForOrderId: null })
    m.cancelOpenCharge.mockRejectedValue(new Error('asaas fora'))
    await expect(reconcileOrderPayment('c1', 'PAYMENT_RECEIVED', asaasPay)).resolves.toBe('ok')
  })
})

describe('syncOrderCharge', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    fakeDb({ asaasPaymentId: 'pay_1' })
    m.companyAsaasClient.mockResolvedValue({ getPayment: m.getPayment })
    m.paymentBlockState.mockResolvedValue({ reason: 'PAGA' })
  })

  it('paga no Asaas: baixa a OS e devolve o estado', async () => {
    m.getPayment.mockResolvedValue({ ...asaasPay, status: 'RECEIVED' })
    const st = await syncOrderCharge('o1')
    expect(m.getPayment).toHaveBeenCalledWith('pay_1')
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', expect.objectContaining({ method: 'PIX_ONLINE' }))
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
    m.getPayment.mockRejectedValue(new AsaasError(503, []))
    await expect(syncOrderCharge('o1')).resolves.toEqual({ reason: 'PAGA' })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('erro que não é do Asaas propaga', async () => {
    m.getPayment.mockResolvedValue({ ...asaasPay, status: 'RECEIVED' })
    m.markOrderPaid.mockRejectedValue(new Error('banco fora'))
    await expect(syncOrderCharge('o1')).rejects.toThrow('banco fora')
  })

  it('sem cobrança aberta só devolve o estado', async () => {
    m.payFindFirst.mockResolvedValue(null)
    await syncOrderCharge('o1')
    expect(m.getPayment).not.toHaveBeenCalled()
  })
})
