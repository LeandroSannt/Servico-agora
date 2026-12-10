import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Prisma } from '@prisma/client'

const findMany = vi.fn()
vi.mock('@/lib/prisma', () => ({ default: { servicePackage: { findMany: (...a: unknown[]) => findMany(...a) } } }))

import {
  loadSellablePackages,
  createPackageSales,
  cancelPackageSales,
  PackageSaleError,
  packageSaleLineName,
  saleLines,
} from '../order-sales'
import { computeOrderTotal } from '../consume'

const pkgRow = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  name: '5 lavagens',
  quantity: 5,
  price: '200.00',
  isActive: true,
  store: { companyId: 'emp1' },
  serviceId: 's1',
  service: { isActive: true },
  ...over,
})

describe('loadSellablePackages', () => {
  beforeEach(() => findMany.mockReset())

  it('devolve um item por id pedido, repetindo o mesmo pacote', async () => {
    findMany.mockResolvedValue([pkgRow()])
    const out = await loadSellablePackages('emp1', ['p1', 'p1'])
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ id: 'p1', name: '5 lavagens', quantity: 5, price: 200, serviceId: 's1' })
  })
  it('sem pacotes não consulta o banco', async () => {
    expect(await loadSellablePackages('emp1', [])).toEqual([])
    expect(findMany).not.toHaveBeenCalled()
  })
  it.each([
    ['de outra empresa', pkgRow({ store: { companyId: 'emp2' } }), 'Pacote não pertence à empresa da OS'],
    ['inativo', pkgRow({ isActive: false }), 'Pacote "5 lavagens" está inativo'],
    ['com serviço inativo', pkgRow({ service: { isActive: false } }), 'Serviço do pacote "5 lavagens" está inativo'],
  ])('recusa pacote %s', async (_l, row, message) => {
    findMany.mockResolvedValue([row])
    await expect(loadSellablePackages('emp1', ['p1'])).rejects.toThrow(message)
  })
  it('recusa pacote inexistente', async () => {
    findMany.mockResolvedValue([])
    await expect(loadSellablePackages('emp1', ['nao-existe'])).rejects.toBeInstanceOf(PackageSaleError)
  })
})

function fakeTx() {
  return {
    clientPackage: { create: vi.fn().mockResolvedValue({ id: 'cp1' }), updateMany: vi.fn() },
    orderProduct: { create: vi.fn(), deleteMany: vi.fn() },
    packageUsage: { findFirst: vi.fn().mockResolvedValue(null) },
    $queryRaw: vi.fn(),
  }
}
const asTx = (t: ReturnType<typeof fakeTx>) => t as unknown as Prisma.TransactionClient

describe('createPackageSales', () => {
  it('cria o pacote ativo ligado à OS e a linha cobrada', async () => {
    const tx = fakeTx()
    await createPackageSales(asTx(tx), {
      orderId: 'os1',
      clientId: 'cli1',
      sellerId: 'u1',
      packages: [{ id: 'p1', name: '5 lavagens', quantity: 5, price: 200, serviceId: 's1' }],
    })
    expect(tx.clientPackage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ clientId: 'cli1', packageId: 'p1', orderId: 'os1', soldById: 'u1', quantity: 5, price: 200 }),
      select: { id: true },
    })
    // status omitido: o default do banco é ACTIVE
    expect(tx.clientPackage.create.mock.calls[0][0].data.status).toBeUndefined()
    expect(tx.orderProduct.create).toHaveBeenCalledWith({
      data: { orderId: 'os1', name: 'Pacote: 5 lavagens', quantity: 1, unitPrice: 200, clientPackageId: 'cp1' },
    })
  })
})

describe('cancelPackageSales', () => {
  it('cancela o pacote e remove a linha cobrada', async () => {
    const tx = fakeTx()
    tx.$queryRaw.mockResolvedValue([{ id: 'cp1', name: '5 lavagens' }])
    await cancelPackageSales(asTx(tx), { orderId: 'os1', ids: ['cp1'] })
    expect(tx.packageUsage.findFirst).toHaveBeenCalledWith({
      where: { clientPackageId: { in: ['cp1'] }, orderId: { not: 'os1' } },
      select: { clientPackageId: true },
    })
    expect(tx.clientPackage.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['cp1'] } },
      data: { status: 'CANCELLED', cancelledAt: expect.any(Date) },
    })
    expect(tx.orderProduct.deleteMany).toHaveBeenCalledWith({ where: { clientPackageId: { in: ['cp1'] } } })
  })
  it('recusa (409) quando o pacote já foi usado em outra OS', async () => {
    const tx = fakeTx()
    tx.$queryRaw.mockResolvedValue([{ id: 'cp1', name: '5 lavagens' }])
    tx.packageUsage.findFirst.mockResolvedValue({ clientPackageId: 'cp1' })
    const err = await cancelPackageSales(asTx(tx), { orderId: 'os1', ids: ['cp1'] }).catch((e) => e)
    expect(err).toBeInstanceOf(PackageSaleError)
    expect(err.status).toBe(409)
    expect(err.message).toContain('5 lavagens')
    expect(tx.clientPackage.updateMany).not.toHaveBeenCalled()
  })
  it('sem ids ou sem venda ativa desta OS não faz nada', async () => {
    const tx = fakeTx()
    await cancelPackageSales(asTx(tx), { orderId: 'os1', ids: [] })
    expect(tx.$queryRaw).not.toHaveBeenCalled()
    tx.$queryRaw.mockResolvedValue([])
    await cancelPackageSales(asTx(tx), { orderId: 'os1', ids: ['cp9'] })
    expect(tx.clientPackage.updateMany).not.toHaveBeenCalled()
  })
})

describe('total da OS com pacote vendido', () => {
  it('o pacote entra como item cobrado e recebe o desconto', () => {
    const services = [{ serviceId: 's1', serviceName: 'Lavagem', price: 50, quantity: 1, usePackageQuantity: 1 }]
    // serviço coberto pelo pacote (0) + pacote 200 = 200; 10% de desconto = 180
    expect(computeOrderTotal(services, saleLines([200]), 10)).toBe(180)
  })
  it('nome da linha', () => {
    expect(packageSaleLineName('5 lavagens')).toBe('Pacote: 5 lavagens')
  })
})
