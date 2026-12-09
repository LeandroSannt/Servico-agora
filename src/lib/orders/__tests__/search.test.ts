import { describe, it, expect } from 'vitest'
import { orderSearchWhere } from '../search'

describe('orderSearchWhere', () => {
  it('sem busca, não restringe', () => {
    expect(orderSearchWhere(null)).toBeUndefined()
    expect(orderSearchWhere(undefined)).toBeUndefined()
    expect(orderSearchWhere('   ')).toBeUndefined()
  })

  it('busca parcial e sem diferenciar maiúsculas em número, descrição, cliente e equipamento (de serviço ou produto)', () => {
    expect(orderSearchWhere('caloi')).toEqual({
      OR: [
        { orderNumber: { contains: 'caloi', mode: 'insensitive' } },
        { description: { contains: 'caloi', mode: 'insensitive' } },
        { client: { name: { contains: 'caloi', mode: 'insensitive' } } },
        {
          services: {
            some: { equipments: { some: { equipment: { name: { contains: 'caloi', mode: 'insensitive' } } } } },
          },
        },
        {
          products: {
            some: { equipments: { some: { equipment: { name: { contains: 'caloi', mode: 'insensitive' } } } } },
          },
        },
      ],
    })
  })

  it('ignora espaços nas pontas do termo', () => {
    const where = orderSearchWhere('  Speed ')
    expect(where?.OR?.[0]).toEqual({ orderNumber: { contains: 'Speed', mode: 'insensitive' } })
  })
})
