import { describe, it, expect } from 'vitest'
import { orderServiceSchema, serviceOrderSchema, orderProductSchema, updateOrderPickupSchema } from '@/lib/validations/order'

describe('orderServiceSchema.quantity', () => {
  const base = { serviceName: 'Limpeza', price: 30 }

  it('aceita quantidade inteira', () => {
    expect(orderServiceSchema.safeParse({ ...base, quantity: 3 }).success).toBe(true)
  })

  it('rejeita quantidade fracionária (coluna Int)', () => {
    const r = orderServiceSchema.safeParse({ ...base, quantity: 1.5 })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Quantidade deve ser inteira')
  })
})

describe('serviceOrderSchema: serviços e produtos', () => {
  const base = { clientId: 'c1', storeId: 's1' }
  const service = { serviceName: 'Limpeza', price: 30, quantity: 1 }
  const product = { name: 'Corrente', quantity: 1, unitPrice: 50 }

  it('aceita OS só com produto', () => {
    const r = serviceOrderSchema.safeParse({ ...base, services: [], products: [product] })
    expect(r.success).toBe(true)
  })

  it('products é opcional e vira []', () => {
    const r = serviceOrderSchema.safeParse({ ...base, services: [service] })
    expect(r.success).toBe(true)
    expect(r.data?.products).toEqual([])
  })

  it('rejeita OS sem serviço e sem produto, com o erro em services', () => {
    const r = serviceOrderSchema.safeParse({ ...base, services: [], products: [] })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Adicione pelo menos um serviço, produto ou pacote')
    expect(r.error?.issues[0].path).toEqual(['services'])
  })

  it('normaliza equipmentIds duplicados', () => {
    const r = serviceOrderSchema.safeParse({
      ...base,
      services: [{ ...service, equipmentIds: ['e1', 'e2', 'e1'] }],
    })
    expect(r.data?.services[0].equipmentIds).toEqual(['e1', 'e2'])
  })
})

describe('orderProductSchema', () => {
  it('rejeita nome vazio', () => {
    const r = orderProductSchema.safeParse({ name: '  ', quantity: 1, unitPrice: 10 })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Nome do produto é obrigatório')
  })

  it('rejeita preço negativo', () => {
    expect(orderProductSchema.safeParse({ name: 'X', quantity: 1, unitPrice: -1 }).success).toBe(false)
  })

  it('arredonda o preço a centavos', () => {
    expect(orderProductSchema.parse({ name: 'X', quantity: 1, unitPrice: 15.555 }).unitPrice).toBe(15.56)
  })

  it('rejeita quantidade 0 ou fracionária', () => {
    expect(orderProductSchema.safeParse({ name: 'X', quantity: 0, unitPrice: 1 }).success).toBe(false)
    expect(orderProductSchema.safeParse({ name: 'X', quantity: 1.5, unitPrice: 1 }).success).toBe(false)
  })

  it('mensagens em português para quantidade e preço vazios (NaN)', () => {
    const q = orderProductSchema.safeParse({ name: 'X', quantity: NaN, unitPrice: 1 })
    expect(q.success).toBe(false)
    expect(q.error?.issues[0].message).toBe('Informe a quantidade')
    const p = orderProductSchema.safeParse({ name: 'X', quantity: 1, unitPrice: NaN })
    expect(p.success).toBe(false)
    expect(p.error?.issues[0].message).toBe('Informe o preço')
  })
})

describe('serviceOrderSchema.createdAt', () => {
  const base = {
    clientId: 'c1',
    storeId: 's1',
    services: [{ serviceName: 'Limpeza', price: 30, quantity: 1 }],
  }

  it('aceita YYYY-MM-DD, vazio e ausente', () => {
    expect(serviceOrderSchema.safeParse({ ...base, createdAt: '2026-10-01' }).success).toBe(true)
    expect(serviceOrderSchema.safeParse({ ...base, createdAt: '' }).success).toBe(true)
    expect(serviceOrderSchema.safeParse(base).success).toBe(true)
  })

  it('rejeita formato e data inválidos', () => {
    expect(serviceOrderSchema.safeParse({ ...base, createdAt: '01/10/2026' }).success).toBe(false)
    expect(serviceOrderSchema.safeParse({ ...base, createdAt: '2026-13-45' }).success).toBe(false)
  })
})

describe('orderProductSchema: catálogo', () => {
  it('aceita produto do catálogo e saveToCatalog', () => {
    const r = orderProductSchema.parse({ name: 'Filtro', quantity: 2, unitPrice: 10, productId: 'p1', saveToCatalog: false })
    expect(r.productId).toBe('p1')
  })
})

describe('previsão de retirada', () => {
  const base = { clientId: 'c1', storeId: 's1', services: [{ serviceName: 'Limpeza', price: 30, quantity: 1 }] }

  it('serviceOrderSchema aceita pickupAt ISO', () => {
    const r = serviceOrderSchema.safeParse({ ...base, pickupAt: '2026-12-10T13:00:00.000Z' })
    expect(r.success).toBe(true)
    expect(r.data?.pickupAt).toBe('2026-12-10T13:00:00.000Z')
  })

  it('serviceOrderSchema aceita pickupAt ausente (o PUT não envia)', () => {
    expect(serviceOrderSchema.safeParse(base).success).toBe(true)
  })

  it('serviceOrderSchema rejeita datetime-local cru (sem fuso)', () => {
    const r = serviceOrderSchema.safeParse({ ...base, pickupAt: '2026-12-10T10:00' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Data de retirada inválida')
  })

  it('updateOrderPickupSchema exige pickupAt e limita o motivo a 300', () => {
    expect(updateOrderPickupSchema.safeParse({ reason: 'x' }).success).toBe(false)
    expect(updateOrderPickupSchema.safeParse({ pickupAt: '2026-12-10T13:00:00.000Z', reason: 'x'.repeat(300) }).success).toBe(true)
    const r = updateOrderPickupSchema.safeParse({ pickupAt: '2026-12-10T13:00:00.000Z', reason: 'x'.repeat(301) })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Motivo com no máximo 300 caracteres')
  })
})
