import { describe, it, expect } from 'vitest'
import { applyPackageSales, saleQuantityForOrder } from '../form-balance'

describe('applyPackageSales', () => {
  it('pacote vendido na OS soma a quantidade inteira ao saldo do serviço', () => {
    const out = applyPackageSales(new Map([['s1', 2]]), [{ serviceId: 's1', quantity: 5 }, { serviceId: 's2', quantity: 3 }], [])
    expect(out.get('s1')).toBe(7)
    expect(out.get('s2')).toBe(3)
  })
  it('venda desfeita tira o que o pacote oferecia, sem ficar negativo', () => {
    const out = applyPackageSales(new Map([['s1', 4]]), [], [{ serviceId: 's1', quantity: 5 }])
    expect(out.get('s1')).toBe(0)
  })
  it('não altera o mapa recebido', () => {
    const base = new Map([['s1', 1]])
    applyPackageSales(base, [{ serviceId: 's1', quantity: 5 }], [])
    expect(base.get('s1')).toBe(1)
  })
})

describe('saleQuantityForOrder', () => {
  const usages = [
    { quantity: 1, order: { id: 'os1' } },
    { quantity: 2, order: { id: 'os2' } },
  ]
  it('desconta só o usado em outras OS', () => {
    expect(saleQuantityForOrder({ quantity: 5, status: 'ACTIVE', usages }, 'os1')).toBe(3)
  })
  it('pacote cancelado não oferece nada', () => {
    expect(saleQuantityForOrder({ quantity: 5, status: 'CANCELLED', usages: [] }, 'os1')).toBe(0)
  })
})
