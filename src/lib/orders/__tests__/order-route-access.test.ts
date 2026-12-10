import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse, type NextRequest } from 'next/server'

const { tx, prisma, requireOrderAccess } = vi.hoisted(() => {
  const tx = {
    clientPackage: { findMany: vi.fn(), updateMany: vi.fn() },
    orderProduct: { deleteMany: vi.fn() },
    packageUsage: { findFirst: vi.fn() },
    serviceOrder: { delete: vi.fn() },
    $queryRaw: vi.fn(),
  }
  const prisma = {
    serviceOrder: { findUnique: vi.fn() },
    clientPackage: { findMany: vi.fn() },
    $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  }
  return { tx, prisma, requireOrderAccess: vi.fn() }
})
vi.mock('@/lib/prisma', () => ({ default: prisma }))
vi.mock('@/lib/orders/access', () => ({ requireOrderAccess: (...a: unknown[]) => requireOrderAccess(...a) }))
vi.mock('@/lib/email/send-email', () => ({ sendOrderFinishedEmail: vi.fn() }))
vi.mock('@/lib/whatsapp', () => ({ sendOrderStatusWhatsApp: vi.fn(), sendOrderPaidWhatsApp: vi.fn() }))

import { GET, PATCH, PUT, DELETE } from '@/app/api/orders/[id]/route'

const ctx = { params: Promise.resolve({ id: 'os1' }) }
const req = (body?: unknown) => ({ json: async () => body ?? {} }) as unknown as NextRequest
const notFound = () => ({ error: NextResponse.json({ error: 'Ordem de serviço não encontrada' }, { status: 404 }) })
const allowed = () => ({ error: null, user: { id: 'u1', role: 'EMPLOYEE', companyId: 'c1' } })

describe('/api/orders/[id]: OS de outra empresa', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireOrderAccess.mockResolvedValue(notFound())
  })

  it.each([
    ['GET', () => GET(req(), ctx)],
    ['PATCH', () => PATCH(req({ status: 'FINISHED' }), ctx)],
    ['PUT', () => PUT(req({}), ctx)],
    ['DELETE', () => DELETE(req(), ctx)],
  ])('%s responde 404 sem ler nem gravar a OS', async (_m, call) => {
    const res = await call()
    expect(res.status).toBe(404)
    expect(requireOrderAccess).toHaveBeenCalledWith('os1')
    expect(prisma.serviceOrder.findUnique).not.toHaveBeenCalled()
    expect(prisma.$transaction).not.toHaveBeenCalled()
    expect(tx.serviceOrder.delete).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/orders/[id] com acesso', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireOrderAccess.mockResolvedValue(allowed())
    prisma.serviceOrder.findUnique.mockResolvedValue({ id: 'os1' })
    tx.clientPackage.findMany.mockResolvedValue([])
    tx.packageUsage.findFirst.mockResolvedValue(null)
  })

  it('exclui a OS da própria empresa', async () => {
    const res = await DELETE(req(), ctx)
    expect(res.status).toBe(200)
    expect(tx.serviceOrder.delete).toHaveBeenCalledWith({ where: { id: 'os1' } })
  })

  it('cancela o pacote vendido na OS e exclui', async () => {
    tx.clientPackage.findMany.mockResolvedValue([{ id: 'cp1' }])
    tx.$queryRaw.mockResolvedValue([{ id: 'cp1', name: '5 lavagens' }])
    const res = await DELETE(req(), ctx)
    expect(res.status).toBe(200)
    expect(tx.clientPackage.updateMany).toHaveBeenCalled()
    expect(tx.serviceOrder.delete).toHaveBeenCalled()
  })

  it('recusa (409) se o pacote vendido na OS já foi usado em outra OS', async () => {
    tx.clientPackage.findMany.mockResolvedValue([{ id: 'cp1' }])
    tx.$queryRaw.mockResolvedValue([{ id: 'cp1', name: '5 lavagens' }])
    tx.packageUsage.findFirst.mockResolvedValue({ clientPackageId: 'cp1' })
    const res = await DELETE(req(), ctx)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('não pode ser excluída')
    expect(tx.serviceOrder.delete).not.toHaveBeenCalled()
  })
})
