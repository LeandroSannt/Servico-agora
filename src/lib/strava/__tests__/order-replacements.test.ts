import { describe, it, expect } from 'vitest'
import { buildOrderReplacements, renewedByEquipment, kmSinceReplacement, cachedGearKm } from '../order-replacements'

describe('renewedByEquipment', () => {
  it('une os componentes de todas as linhas do mesmo equipamento, sem repetir', () => {
    const map = renewedByEquipment([
      { renewsComponents: ['chain', 'cassette'], equipmentIds: ['bike1'] },
      { renewsComponents: ['chain', 'general_service'], equipmentIds: ['bike1', 'bike2'] },
    ])
    expect(map.get('bike1')).toEqual(['chain', 'cassette', 'general_service'])
    expect(map.get('bike2')).toEqual(['chain', 'general_service'])
  })

  it('ignora chaves desconhecidas e linhas sem equipamento', () => {
    const map = renewedByEquipment([
      { renewsComponents: ['chain', 'motor_turbo'], equipmentIds: ['bike1'] },
      { renewsComponents: ['tires'], equipmentIds: [] },
      { renewsComponents: [], equipmentIds: ['bike2'] },
    ])
    expect(map.get('bike1')).toEqual(['chain'])
    expect(map.has('bike2')).toBe(false)
    expect(map.size).toBe(1)
  })
})

describe('buildOrderReplacements', () => {
  it('gera uma troca por componente com o km confirmado do equipamento', () => {
    expect(
      buildOrderReplacements(
        [{ renewsComponents: ['chain', 'cassette'], equipmentIds: ['bike1'] }],
        { bike1: 5544 }
      )
    ).toEqual([
      { equipmentId: 'bike1', componentKey: 'chain', replacedAtKm: 5544 },
      { equipmentId: 'bike1', componentKey: 'cassette', replacedAtKm: 5544 },
    ])
  })

  it('não gera troca para equipamento sem km conhecido', () => {
    expect(
      buildOrderReplacements(
        [{ renewsComponents: ['chain'], equipmentIds: ['bike1', 'bike2'] }],
        { bike2: 120 }
      )
    ).toEqual([{ equipmentId: 'bike2', componentKey: 'chain', replacedAtKm: 120 }])
  })

  it('aceita km zero (bike nova)', () => {
    expect(
      buildOrderReplacements([{ renewsComponents: ['tires'], equipmentIds: ['bike1'] }], { bike1: 0 })
    ).toEqual([{ equipmentId: 'bike1', componentKey: 'tires', replacedAtKm: 0 }])
  })

  it('não gera nada quando nenhum serviço renova componente', () => {
    expect(buildOrderReplacements([{ renewsComponents: [], equipmentIds: ['bike1'] }], { bike1: 10 })).toEqual([])
  })
})

describe('kmSinceReplacement', () => {
  it('é a diferença entre o km da bike e o km da última troca', () => {
    expect(kmSinceReplacement(5544, 5000)).toBe(544)
  })

  it('nunca é negativo (km confirmado na loja à frente do Strava)', () => {
    expect(kmSinceReplacement(5544, 5600)).toBe(0)
  })

  it('sem km da bike, conta a partir de zero: troca em -300 significa 300 km já rodados', () => {
    expect(kmSinceReplacement(null, -300)).toBe(300)
  })

  it('sem troca registrada é zero', () => {
    expect(kmSinceReplacement(5544, undefined)).toBe(0)
  })
})

describe('cachedGearKm', () => {
  const gear = [
    { id: 'b1', distance: 5543785 },
    { id: 'b2', distance: 0 },
  ]

  it('converte a distância do gear (metros) em km', () => {
    expect(cachedGearKm(gear, 'b1')).toBeCloseTo(5543.785)
    expect(cachedGearKm(gear, 'b2')).toBe(0)
  })

  it('devolve null sem gear vinculado, sem cache ou com cache em formato inesperado', () => {
    expect(cachedGearKm(gear, null)).toBeNull()
    expect(cachedGearKm(gear, 'b9')).toBeNull()
    expect(cachedGearKm(null, 'b1')).toBeNull()
    expect(cachedGearKm({ id: 'b1' }, 'b1')).toBeNull()
    expect(cachedGearKm([{ id: 'b1', distance: 'x' }], 'b1')).toBeNull()
  })
})
