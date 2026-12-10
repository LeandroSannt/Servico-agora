import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireOrderAccess: vi.fn(),
  markOrderPaid: vi.fn(),
  cancelOpenCharge: vi.fn(),
  findUnique: vi.fn(),
  findUniqueOrThrow: vi.fn(),
}))
vi.mock('@/lib/orders/access', () => ({ requireOrderAccess: mocks.requireOrderAccess }))
vi.mock('@/lib/orders/mark-paid', () => ({ markOrderPaid: mocks.markOrderPaid }))
vi.mock('@/lib/payments/order-charge', () => ({ cancelOpenCharge: mocks.cancelOpenCharge }))
vi.mock('@/lib/prisma', () => ({
  default: { serviceOrder: { findUnique: mocks.findUnique, findUniqueOrThrow: mocks.findUniqueOrThrow } },
}))

import { NextRequest } from 'next/server'
import { PATCH } from '../route'

const params = { params: Promise.resolve({ id: 'o1' }) }
const req = () =>
  new NextRequest('http://localhost/api/orders/o1', {
    method: 'PATCH',
    body: JSON.stringify({ status: 'PAID' }),
    headers: { 'content-type': 'application/json' },
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.requireOrderAccess.mockResolvedValue({})
  mocks.findUnique.mockResolvedValue({ id: 'o1', status: 'FINISHED', services: [] })
  mocks.findUniqueOrThrow.mockResolvedValue({ id: 'o1', status: 'PAID', services: [], products: [] })
})

describe('PATCH /api/orders/[id]: baixa manual', () => {
  it('cancela a cobrança aberta quando a baixa mudou a OS', async () => {
    mocks.markOrderPaid.mockResolvedValue({ changed: true })
    await PATCH(req(), params)
    expect(mocks.cancelOpenCharge).toHaveBeenCalledWith('o1')
  })

  it('não cancela quando a OS já estava paga', async () => {
    mocks.markOrderPaid.mockResolvedValue({ changed: false })
    await PATCH(req(), params)
    expect(mocks.cancelOpenCharge).not.toHaveBeenCalled()
  })
})
