import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  state: vi.fn(),
  create: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ default: { serviceOrder: { findUnique: mocks.findUnique } } }))
vi.mock('@/lib/payments/order-charge', async (orig) => ({
  ...(await orig<typeof import('@/lib/payments/order-charge')>()),
  paymentBlockState: mocks.state,
  createOrderCharge: mocks.create,
}))

import { NextRequest } from 'next/server'
import { GET, POST } from '../[token]/payment/route'
import { ChargeError } from '@/lib/payments/order-charge'

const TOKEN = 'a'.repeat(32)
const ctx = (token: string) => ({ params: Promise.resolve({ token }) })
const post = (body: unknown) =>
  new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const get = () => new NextRequest('http://localhost/x')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findUnique.mockResolvedValue({ id: 'o1' })
  mocks.state.mockResolvedValue({ available: true, alerts: ['segredo da equipe'], charge: null })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('/api/public/os/[token]/payment', () => {
  it('token com formato inválido responde 404 sem ir ao banco', async () => {
    const res = await GET(get(), ctx('curto'))
    expect(res.status).toBe(404)
    expect(mocks.findUnique).not.toHaveBeenCalled()
  })

  it('token válido porém desconhecido responde 404', async () => {
    mocks.findUnique.mockResolvedValue(null)
    expect((await GET(get(), ctx(TOKEN))).status).toBe(404)
  })

  it('GET não expõe alerts', async () => {
    const res = await GET(get(), ctx(TOKEN))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.available).toBe(true)
    expect('alerts' in body).toBe(false)
  })

  it('POST com BOLETO responde 400', async () => {
    const res = await POST(post({ method: 'BOLETO' }), ctx(TOKEN))
    expect(res.status).toBe(400)
    expect(typeof (await res.json()).error).toBe('string')
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('POST válido cria a cobrança e devolve o estado sem alerts', async () => {
    const res = await POST(post({ method: 'PIX' }), ctx(TOKEN))
    expect(res.status).toBe(200)
    expect(mocks.create).toHaveBeenCalledWith('o1', { method: 'PIX' })
    expect('alerts' in (await res.json())).toBe(false)
  })

  it('ChargeError responde 400 com code', async () => {
    mocks.create.mockRejectedValue(new ChargeError('DOCUMENTO_INVALIDO', 'CPF/CNPJ inválido'))
    const res = await POST(post({ method: 'PIX' }), ctx(TOKEN))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'CPF/CNPJ inválido', code: 'DOCUMENTO_INVALIDO' })
  })

  it('erro desconhecido responde 500 genérico', async () => {
    mocks.create.mockRejectedValue(new Error('boom'))
    const res = await POST(post({ method: 'PIX' }), ctx(TOKEN))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Erro ao processar pagamento' })
  })
})
