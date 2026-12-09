import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  sendPaid: vi.fn(),
  sync: vi.fn(),
  loadKm: vi.fn(),
}))
vi.mock('@/lib/prisma', () => {
  const prisma = {
    serviceOrder: { findUnique: mocks.findUnique, updateMany: mocks.updateMany },
    $transaction: async (cb: (tx: unknown) => unknown) => cb(prisma),
  }
  return { default: prisma }
})
vi.mock('@/lib/whatsapp', () => ({ sendOrderPaidWhatsApp: mocks.sendPaid }))
vi.mock('@/lib/strava/order-maintenance', () => ({
  syncOrderMaintenance: mocks.sync,
  loadOrderEquipmentKm: mocks.loadKm,
}))

import { markOrderPaid } from '../mark-paid'

const order = (status: string) => ({
  id: 'o1',
  status,
  finishedAt: null,
  orderNumber: 7,
  description: null,
  createdAt: new Date('2026-01-01'),
  paidAt: new Date('2026-01-02'),
  totalAmount: 100,
  discountPercent: 0,
  isVipOrder: false,
  client: { name: 'Ana', phone: '11999999999', email: 'a@x.com' },
  store: { name: 'Loja', company: { id: 'c1', name: 'Empresa' } },
  services: [],
  products: [],
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateMany.mockResolvedValue({ count: 1 })
  mocks.loadKm.mockResolvedValue([])
  mocks.sendPaid.mockResolvedValue(true)
})

describe('markOrderPaid', () => {
  it('OS FINISHED: baixa, grava a forma de pagamento e manda o recibo', async () => {
    mocks.findUnique.mockResolvedValue(order('FINISHED'))
    const res = await markOrderPaid('o1', { method: 'PIX_ONLINE' })
    expect(res).toEqual({ changed: true })
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'o1', status: { not: 'PAID' } },
        data: expect.objectContaining({ status: 'PAID', paymentMethod: 'PIX_ONLINE' }),
      })
    )
    expect(mocks.sync).not.toHaveBeenCalled()
    expect(mocks.sendPaid).toHaveBeenCalledTimes(1)
  })

  it('OS já PAID: sem efeitos', async () => {
    mocks.findUnique.mockResolvedValue(order('PAID'))
    const res = await markOrderPaid('o1', { method: 'MANUAL' })
    expect(res).toEqual({ changed: false })
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(mocks.sendPaid).not.toHaveBeenCalled()
  })

  it('updateMany com count 0 (outra baixa ganhou): sem efeitos', async () => {
    mocks.findUnique.mockResolvedValue(order('FINISHED'))
    mocks.updateMany.mockResolvedValue({ count: 0 })
    const res = await markOrderPaid('o1', { method: 'CARTAO_ONLINE' })
    expect(res).toEqual({ changed: false })
    expect(mocks.sendPaid).not.toHaveBeenCalled()
  })

  it('onPaid roda dentro da transação depois da baixa', async () => {
    mocks.findUnique.mockResolvedValue(order('FINISHED'))
    const onPaid = vi.fn().mockResolvedValue(undefined)
    await markOrderPaid('o1', { method: 'PIX_ONLINE', onPaid })
    expect(onPaid).toHaveBeenCalledTimes(1)
    expect(onPaid.mock.calls[0][0]).toHaveProperty('serviceOrder')
    expect(onPaid.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.updateMany.mock.invocationCallOrder[0])
  })

  it('onPaid não roda quando outra baixa ganhou; erro nele derruba a baixa sem recibo', async () => {
    mocks.findUnique.mockResolvedValue(order('FINISHED'))
    mocks.updateMany.mockResolvedValue({ count: 0 })
    const onPaid = vi.fn()
    await markOrderPaid('o1', { method: 'PIX_ONLINE', onPaid })
    expect(onPaid).not.toHaveBeenCalled()

    mocks.updateMany.mockResolvedValue({ count: 1 })
    await expect(
      markOrderPaid('o1', { method: 'PIX_ONLINE', onPaid: vi.fn().mockRejectedValue(new Error('linha mudou')) })
    ).rejects.toThrow('linha mudou')
    expect(mocks.sendPaid).not.toHaveBeenCalled()
  })

  it('OS em andamento sem completion: usa o km sugerido na sincronização', async () => {
    mocks.findUnique.mockResolvedValue(order('IN_PROGRESS'))
    mocks.loadKm.mockResolvedValue([
      { id: 'e1', suggestedKm: 1200 },
      { id: 'e2', suggestedKm: null },
    ])
    await markOrderPaid('o1', { method: 'PIX_ONLINE' })
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ finishedAt: expect.any(Date) }) })
    )
    expect(mocks.sync).toHaveBeenCalledWith(expect.anything(), 'o1', { e1: 1200 }, undefined)
  })

  it('completion do PATCH vale sobre o sugerido', async () => {
    mocks.findUnique.mockResolvedValue(order('IN_PROGRESS'))
    mocks.loadKm.mockResolvedValue([{ id: 'e1', suggestedKm: 1200 }])
    await markOrderPaid('o1', {
      method: 'MANUAL',
      completion: { kmByEquipment: { e1: 1500 }, recommendations: { e1: 'trocar' } },
    })
    expect(mocks.sync).toHaveBeenCalledWith(expect.anything(), 'o1', { e1: 1500 }, { e1: 'trocar' })
  })
})
