import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const db = vi.hoisted(() => ({
  events: new Set<string>(),
  payments: [] as Array<Record<string, unknown>>,
  order: { status: 'FINISHED', totalAmount: 80 } as Record<string, unknown>,
  markOrderPaid: vi.fn(),
  companyWebhookToken: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    asaasWebhookEvent: {
      create: async ({ data }: { data: { id: string } }) => {
        if (db.events.has(data.id)) throw Object.assign(new Error('dup'), { code: 'P2002' })
        db.events.add(data.id)
        return data
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        db.events.delete(where.id)
      },
    },
    orderPayment: {
      findFirst: async ({ where }: { where: { OR: Array<Record<string, string>> } }) =>
        db.payments.find((p) => where.OR.some((c) => Object.entries(c).every(([k, v]) => p[k] === v))) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; status?: string }; data: Record<string, unknown> }) => {
        const row = db.payments.find((p) => p.id === where.id && (!where.status || p.status === where.status))
        if (!row) return { count: 0 }
        Object.assign(row, data)
        return { count: 1 }
      },
    },
    serviceOrder: { findUnique: async () => db.order },
  },
}))
vi.mock('@/lib/payments/gateway', () => ({ companyWebhookToken: db.companyWebhookToken, companyAsaasClient: vi.fn() }))
vi.mock('@/lib/payments/order-charge', async (orig) => ({
  ...(await orig<typeof import('@/lib/payments/order-charge')>()),
  paymentBlockState: vi.fn(),
  cancelOpenCharge: vi.fn(),
}))
vi.mock('@/lib/orders/mark-paid', async () => {
  const prisma = (await import('@/lib/prisma')).default
  return {
    markOrderPaid: async (id: string, opts: { method: string; onPaid?: (tx: unknown) => Promise<void> }) => {
      db.markOrderPaid(id, { method: opts.method })
      if (db.order.status === 'PAID') return { changed: false }
      await opts.onPaid?.(prisma)
      db.order.status = 'PAID'
      return { changed: true }
    },
  }
})

import { POST } from '../[companyId]/route'

function call(body: unknown, token: string | null = 'tok-c1', companyId = 'c1') {
  const req = new NextRequest(`http://localhost/api/webhooks/asaas/empresa/${companyId}`, {
    method: 'POST',
    headers: token ? { 'asaas-access-token': token } : {},
    body: JSON.stringify(body),
  })
  return POST(req, { params: { companyId } })
}

const payload = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  event: 'PAYMENT_CONFIRMED',
  payment: { id: 'pay_1', customer: 'cus', value: 80, dueDate: '2026-12-12', status: 'CONFIRMED', billingType: 'PIX', ...over },
})

describe('POST /api/webhooks/asaas/empresa/[companyId]', () => {
  beforeEach(() => {
    db.events.clear()
    db.markOrderPaid.mockReset()
    db.order = { status: 'FINISHED', totalAmount: 80 }
    db.payments = [
      { id: 'op1', companyId: 'c1', orderId: 'o1', status: 'PENDING', installmentCount: 1, openForOrderId: 'o1', asaasPaymentId: 'pay_1', asaasInstallmentId: null },
    ]
    db.companyWebhookToken.mockReset()
    db.companyWebhookToken.mockImplementation(async (id: string) => (id === 'c1' ? 'tok-c1' : id === 'c2' ? 'tok-c2' : null))
  })

  it('sem cabeçalho → 401', async () => {
    expect((await call(payload('e1'), null)).status).toBe(401)
  })

  it('token de outra empresa → 401', async () => {
    expect((await call(payload('e1'), 'tok-c2')).status).toBe(401)
  })

  it('empresa sem token → 401', async () => {
    expect((await call(payload('e1'), 'x', 'c9')).status).toBe(401)
  })

  it('payload sem payment é ignorado', async () => {
    const res = await call({ id: 'e1', event: 'PAYMENT_CONFIRMED' })
    expect(await res.json()).toEqual({ ignored: true })
  })

  it('mesmo evento duas vezes baixa uma vez', async () => {
    expect((await call(payload('e1'))).status).toBe(200)
    const second = await call(payload('e1'))
    expect(await second.json()).toEqual({ duplicate: true })
    expect(db.markOrderPaid).toHaveBeenCalledTimes(1)
  })

  it('parcelas 1 e 2 de um cartão 3x baixam a OS uma vez', async () => {
    db.payments = [
      { id: 'op1', companyId: 'c1', orderId: 'o1', status: 'PENDING', installmentCount: 3, openForOrderId: 'o1', asaasPaymentId: 'pay_1', asaasInstallmentId: 'ins_1' },
    ]
    const card = { billingType: 'CREDIT_CARD', installment: 'ins_1', value: 26.66 }
    await call(payload('e1', { ...card, id: 'pay_1' }))
    await call(payload('e2', { ...card, id: 'pay_2' }))
    expect(db.markOrderPaid).toHaveBeenCalledTimes(1)
    expect(db.markOrderPaid).toHaveBeenCalledWith('o1', { method: 'CARTAO_ONLINE' })
  })

  it('concilia mesmo com o gateway desligado', async () => {
    // a rota não consulta o estado do gateway: só o token e a cobrança aberta
    const res = await call(payload('e1'))
    expect(res.status).toBe(200)
    expect(db.markOrderPaid).toHaveBeenCalledTimes(1)
  })

  it('cobrança desconhecida responde 200 (ignorada)', async () => {
    const res = await call(payload('e1', { id: 'pay_x' }))
    expect(res.status).toBe(200)
    expect(db.markOrderPaid).not.toHaveBeenCalled()
  })

  it('erro interno → 500 e o evento é liberado para o reenvio', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    db.markOrderPaid.mockImplementation(() => {
      throw new Error('boom')
    })
    const res = await call(payload('e1'))
    expect(res.status).toBe(500)
    expect(db.events.has('c1:e1')).toBe(false)
  })
})
