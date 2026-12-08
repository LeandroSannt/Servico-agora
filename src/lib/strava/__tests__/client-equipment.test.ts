import { describe, it, expect } from 'vitest'
import { clientEquipmentSchema, unlinkedStravaBikes } from '../client-equipment'

const gear = [
  { id: 'b1', name: 'Speed', distance: 5_544_000, retired: false },
  { id: 'b2', name: 'MTB', distance: 1_200_400, retired: false },
  { id: 'b3', name: 'Antiga', distance: 9_000_000, retired: true },
  { id: 'g1', name: 'Tênis', distance: 300_000, retired: false },
]

describe('unlinkedStravaBikes', () => {
  it('lista as bikes do Strava que ainda não estão em nenhum equipamento, com o km', () => {
    expect(unlinkedStravaBikes(gear, [{ stravaGearId: 'b1' }, { stravaGearId: null }])).toEqual([
      { id: 'b2', name: 'MTB', distanceKm: 1200 },
    ])
  })

  it('deixa de fora bike aposentada e o que não é bike (tênis)', () => {
    expect(unlinkedStravaBikes(gear, []).map((b) => b.id)).toEqual(['b1', 'b2'])
  })

  it('cache vazio ou em formato inesperado não oferece nada', () => {
    expect(unlinkedStravaBikes(null, [])).toEqual([])
    expect(unlinkedStravaBikes({ nada: true }, [])).toEqual([])
    expect(unlinkedStravaBikes([null, 'x', { id: 7 }], [])).toEqual([])
  })
})

describe('clientEquipmentSchema', () => {
  it('aceita só o nome; campos vazios viram null', () => {
    expect(clientEquipmentSchema.parse({ name: '  Speed  ', brand: '', model: '   ' })).toEqual({
      name: 'Speed',
      brand: null,
      model: null,
      stravaGearId: null,
    })
  })

  it('guarda marca, modelo e a bike do Strava escolhida', () => {
    expect(
      clientEquipmentSchema.parse({ name: 'Speed', brand: 'Caloi', model: 'Strada', stravaGearId: 'b1' })
    ).toEqual({ name: 'Speed', brand: 'Caloi', model: 'Strada', stravaGearId: 'b1' })
  })

  it('recusa nome vazio ou longo demais', () => {
    expect(clientEquipmentSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(clientEquipmentSchema.safeParse({ name: 'x'.repeat(81) }).success).toBe(false)
  })
})
