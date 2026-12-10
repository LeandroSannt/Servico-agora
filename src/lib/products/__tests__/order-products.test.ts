import { describe, it, expect, vi } from 'vitest'
import { resolveOrderProducts, ProductAccessError } from '../order-products'

const base = { name: 'Filtro', quantity: 1, unitPrice: 10 }
const os = { storeId: 's1', companyId: 'c1' }

function fakeTx(found: string[] = []) {
  return {
    product: {
      findMany: vi.fn(async () => found.map((id) => ({ id }))),
      create: vi.fn(async ({ data }: { data: { name: string } }) => ({ id: `new-${data.name}` })),
    },
  }
}

describe('resolveOrderProducts', () => {
  it('mantém avulso sem vínculo', async () => {
    const tx = fakeTx()
    expect(await resolveOrderProducts(tx as never, os, [base])).toEqual([{ ...base, productId: null }])
    expect(tx.product.create).not.toHaveBeenCalled()
  })
  it('vincula produto de qualquer loja da empresa da OS', async () => {
    const tx = fakeTx(['p1'])
    const r = await resolveOrderProducts(tx as never, os, [{ ...base, productId: 'p1' }])
    expect(r[0].productId).toBe('p1')
    expect(tx.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['p1'] }, store: { companyId: 'c1' } } })
    )
  })
  it('rejeita produto de outra empresa', async () => {
    const tx = fakeTx([])
    await expect(resolveOrderProducts(tx as never, os, [{ ...base, productId: 'x' }])).rejects.toBeInstanceOf(ProductAccessError)
  })
  it('salva no catálogo quando pedido', async () => {
    const tx = fakeTx()
    const r = await resolveOrderProducts(tx as never, os, [{ ...base, saveToCatalog: true }])
    expect(tx.product.create).toHaveBeenCalledWith({ data: { name: 'Filtro', price: 10, storeId: 's1' } })
    expect(r[0].productId).toBe('new-Filtro')
  })
})
