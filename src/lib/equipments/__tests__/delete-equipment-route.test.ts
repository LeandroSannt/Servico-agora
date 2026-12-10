import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse, type NextRequest } from 'next/server'

const tx = {
  $queryRaw: vi.fn(),
  orderServiceEquipment: { count: vi.fn() },
  orderProductEquipment: { count: vi.fn() },
  orderEquipmentKm: { count: vi.fn() },
  orderRecommendation: { count: vi.fn() },
  componentReplacement: { count: vi.fn() },
  equipment: { update: vi.fn(), delete: vi.fn() },
}

vi.mock('@/lib/prisma', () => ({
  default: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}))
const requireClientAccess = vi.fn()
vi.mock('@/lib/equipments/client-access', () => ({
  requireClientAccess: (...args: unknown[]) => requireClientAccess(...args),
}))

import { DELETE } from '@/app/api/clients/[id]/equipments/[equipmentId]/route'

const call = () =>
  DELETE({} as NextRequest, { params: Promise.resolve({ id: 'cli1', equipmentId: 'eq1' }) })

const COUNTERS = [
  tx.orderServiceEquipment.count,
  tx.orderProductEquipment.count,
  tx.orderEquipmentKm.count,
  tx.orderRecommendation.count,
  tx.componentReplacement.count,
]

describe('DELETE /api/clients/[id]/equipments/[equipmentId]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireClientAccess.mockResolvedValue({ error: null, user: { id: 'u1' }, client: { id: 'cli1' } })
    tx.$queryRaw.mockResolvedValue([{ id: 'eq1' }])
    COUNTERS.forEach((c) => c.mockResolvedValue(0))
  })

  it('exclui de verdade o equipamento sem nenhum vínculo com OS', async () => {
    const res = await call()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ archived: false })
    expect(tx.equipment.delete).toHaveBeenCalledWith({ where: { id: 'eq1' } })
    expect(tx.equipment.update).not.toHaveBeenCalled()
  })

  it.each([
    ['serviço de OS', 0],
    ['produto de OS', 1],
    ['km registrado em OS', 2],
    ['recomendação de OS', 3],
    ['troca de componente vinda de OS', 4],
  ])('arquiva (não apaga) o equipamento com %s', async (_label, index) => {
    COUNTERS[index].mockResolvedValue(1)
    const res = await call()
    expect(await res.json()).toEqual({ archived: true })
    expect(tx.equipment.update).toHaveBeenCalledWith({ where: { id: 'eq1' }, data: { isActive: false } })
    expect(tx.equipment.delete).not.toHaveBeenCalled()
  })

  it('só conta trocas de componente ligadas a uma OS', async () => {
    await call()
    expect(tx.componentReplacement.count).toHaveBeenCalledWith({
      where: { equipmentId: 'eq1', orderId: { not: null } },
    })
  })

  it('404 quando o equipamento não é deste cliente', async () => {
    tx.$queryRaw.mockResolvedValue([])
    const res = await call()
    expect(res.status).toBe(404)
    expect(tx.equipment.delete).not.toHaveBeenCalled()
    expect(tx.equipment.update).not.toHaveBeenCalled()
  })

  it('devolve o erro de acesso (sem login ou loja de outra empresa) sem tocar no banco', async () => {
    requireClientAccess.mockResolvedValue({ error: NextResponse.json({ error: 'Sem acesso' }, { status: 403 }) })
    const res = await call()
    expect(res.status).toBe(403)
    expect(tx.$queryRaw).not.toHaveBeenCalled()
  })

  it('500 quando o banco falha', async () => {
    tx.$queryRaw.mockRejectedValue(new Error('db fora'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call()
    expect(res.status).toBe(500)
  })
})
