import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  loadBillingState: vi.fn(),
  findUnique: vi.fn(),
  state: vi.fn(),
  create: vi.fn(),
  cancel: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/billing/service', () => ({ loadBillingState: mocks.loadBillingState }))
vi.mock('@/lib/prisma', () => ({ default: { serviceOrder: { findUnique: mocks.findUnique } } }))
vi.mock('@/lib/payments/order-charge', async (orig) => ({
  ...(await orig<typeof import('@/lib/payments/order-charge')>()),
  paymentBlockState: mocks.state,
  createOrderCharge: mocks.create,
  cancelOpenCharge: mocks.cancel,
}))

import { NextRequest } from 'next/server'
import { GET, POST, DELETE } from '../payment/route'
import { AsaasError } from '@/lib/asaas/types'

const params = { params: Promise.resolve({ id: 'o1' }) }
const session = { user: { id: 'u1', name: 'A', email: 'a@x.com', role: 'EMPLOYEE', companyId: 'c1', storeId: 's1' } }
const post = (body: unknown) =>
  new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const plain = (method: string) => new NextRequest('http://localhost/x', { method })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue(session)
  mocks.loadBillingState.mockResolvedValue({ blocked: false })
  mocks.findUnique.mockResolvedValue({ store: { companyId: 'c1' } })
  mocks.state.mockResolvedValue({ available: true, alerts: ['aviso'], charge: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('/api/orders/[id]/payment', () => {
  it('sem sessão responde 401', async () => {
    mocks.auth.mockResolvedValue(null)
    expect((await GET(plain('GET'), params)).status).toBe(401)
    expect(mocks.state).not.toHaveBeenCalled()
  })

  it('OS de outra empresa responde 404', async () => {
    mocks.findUnique.mockResolvedValue({ store: { companyId: 'outra' } })
    expect((await GET(plain('GET'), params)).status).toBe(404)
  })

  it('GET inclui alerts', async () => {
    const body = await (await GET(plain('GET'), params)).json()
    expect(body.alerts).toEqual(['aviso'])
  })

  it('POST cria e devolve o estado com alerts', async () => {
    const res = await POST(post({ method: 'CREDIT_CARD', installments: '3' }), params)
    expect(res.status).toBe(200)
    expect(mocks.create).toHaveBeenCalledWith('o1', { method: 'CREDIT_CARD', installments: 3 })
    expect((await res.json()).alerts).toEqual(['aviso'])
  })

  it('AsaasError no POST responde 502 com mensagem genérica', async () => {
    mocks.create.mockRejectedValue(new AsaasError(400, ['chave inválida xyz']))
    const res = await POST(post({ method: 'PIX' }), params)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'Não foi possível gerar a cobrança agora. Tente novamente.' })
  })

  it('DELETE cancela e devolve o estado', async () => {
    const res = await DELETE(plain('DELETE'), params)
    expect(res.status).toBe(200)
    expect(mocks.cancel).toHaveBeenCalledWith('o1')
  })
})
