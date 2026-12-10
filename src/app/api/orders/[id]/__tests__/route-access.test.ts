import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  loadBillingState: vi.fn(),
  findUnique: vi.fn(),
  del: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/billing/service', () => ({ loadBillingState: mocks.loadBillingState }))
vi.mock('@/lib/prisma', () => ({
  default: { serviceOrder: { findUnique: mocks.findUnique, delete: mocks.del } },
}))

import { NextRequest } from 'next/server'
import { DELETE, GET, PATCH, PUT } from '../route'

const params = { params: Promise.resolve({ id: 'o1' }) }
const req = (method: string) =>
  new NextRequest('http://localhost/api/orders/o1', {
    method,
    ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}', headers: { 'content-type': 'application/json' } }),
  })

const session = { user: { id: 'u1', name: 'A', email: 'a@x.com', role: 'EMPLOYEE', companyId: 'c1', storeId: 's1' } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue(session)
  mocks.loadBillingState.mockResolvedValue({ blocked: false })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('/api/orders/[id]: acesso', () => {
  const handlers = { GET, PATCH, PUT, DELETE }

  it.each(Object.keys(handlers))('%s sem sessão responde 401', async (m) => {
    mocks.auth.mockResolvedValue(null)
    const res = await handlers[m as keyof typeof handlers](req(m), params)
    expect(res.status).toBe(401)
    expect(mocks.del).not.toHaveBeenCalled()
  })

  it.each(Object.keys(handlers))('%s de OS de outra empresa responde 404', async (m) => {
    mocks.findUnique.mockResolvedValue({ store: { companyId: 'outra' } })
    const res = await handlers[m as keyof typeof handlers](req(m), params)
    expect(res.status).toBe(404)
    expect(mocks.del).not.toHaveBeenCalled()
  })

  it.each(Object.keys(handlers))('%s com empresa bloqueada responde 402', async (m) => {
    mocks.loadBillingState.mockResolvedValue({ blocked: true })
    const res = await handlers[m as keyof typeof handlers](req(m), params)
    expect(res.status).toBe(402)
    expect(mocks.findUnique).not.toHaveBeenCalled()
  })

  it('GET da própria OS passa pela checagem', async () => {
    // 1ª chamada: requireOrderAccess; 2ª: a busca da própria rota (OS inexistente → 404 da rota)
    mocks.findUnique.mockResolvedValueOnce({ store: { companyId: 'c1' } })
    mocks.findUnique.mockResolvedValueOnce({
      id: 'o1',
      store: { id: 's1', company: { id: 'c1', name: 'E', primaryColor: null, logoUrl: null, logoMimeType: null, logoUpdatedAt: null } },
    })
    const res = await GET(req('GET'), params)
    expect([401, 402, 404]).not.toContain(res.status)
  })
})
