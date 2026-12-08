import { describe, it, expect } from 'vitest'
import { buildMaintenanceDue, type DueClientRow } from '../maintenance-due'

// Tudo trocado no km informado: nenhum componente padrão vencido
const fresh = (km: number) =>
  ['chain', 'tires', 'brake_pads', 'cassette', 'cables', 'bar_tape', 'general_service'].map((componentKey) => ({
    componentKey,
    replacedAtKm: km,
  }))

function client(overrides: Partial<DueClientRow> = {}): DueClientRow {
  return {
    id: 'c1',
    name: 'Ana',
    phone: '85999990000',
    storeName: 'Loja',
    cachedGear: [{ id: 'b1', distance: 5_000_000 }],
    kmUpdatedAt: new Date('2026-12-07T12:00:00Z'),
    contactedAt: null,
    equipments: [{ id: 'e1', name: 'Speed', stravaGearId: 'b1', replacements: fresh(5000), customComponents: [] }],
    ...overrides,
  }
}

describe('buildMaintenanceDue', () => {
  it('deixa de fora quem está com tudo em dia', () => {
    expect(buildMaintenanceDue([client()])).toEqual([])
  })

  it('lista a bike com o componente vencido e quanto passou', () => {
    // Corrente trocada no km 1.500: 3.500 km rodados para um intervalo de 3.000
    const replacements = [{ componentKey: 'chain', replacedAtKm: 1500 }, ...fresh(5000).slice(1)]
    const [due] = buildMaintenanceDue([
      client({ equipments: [{ id: 'e1', name: 'Speed', stravaGearId: 'b1', replacements, customComponents: [] }] }),
    ])
    expect(due.bikes).toHaveLength(1)
    expect(due.bikes[0].totalKm).toBe(5000)
    expect(due.bikes[0].overdue.map((o) => o.key)).toEqual(['chain'])
    expect(due.worstOverKm).toBe(500)
    expect(due.kmUpdatedAt).toBe('2026-12-07T12:00:00.000Z')
  })

  it('componente só em atenção (80% a 99%) não entra', () => {
    // Corrente com 2.500 de 3.000 km
    const replacements = [{ componentKey: 'chain', replacedAtKm: 2500 }, ...fresh(5000).slice(1)]
    expect(
      buildMaintenanceDue([
        client({ equipments: [{ id: 'e1', name: 'Speed', stravaGearId: 'b1', replacements, customComponents: [] }] }),
      ])
    ).toEqual([])
  })

  it('ignora bike aposentada no Strava e bike que não está no cache', () => {
    const overdue = [{ componentKey: 'chain', replacedAtKm: 0 }, ...fresh(5000).slice(1)]
    expect(
      buildMaintenanceDue([
        client({
          cachedGear: [{ id: 'b1', distance: 5_000_000, retired: true }],
          equipments: [
            { id: 'e1', name: 'Speed', stravaGearId: 'b1', replacements: overdue, customComponents: [] },
            { id: 'e2', name: 'Outra', stravaGearId: 'b9', replacements: [], customComponents: [] },
          ],
        }),
      ])
    ).toEqual([])
  })

  it('quem ainda não foi avisado vem primeiro; depois, quem passou mais do intervalo', () => {
    const overdueBy = (replacedAtKm: number) => [{ componentKey: 'chain', replacedAtKm }, ...fresh(5000).slice(1)]
    const bike = (replacedAtKm: number) => [
      { id: 'e', name: 'Speed', stravaGearId: 'b1', replacements: overdueBy(replacedAtKm), customComponents: [] },
    ]
    const result = buildMaintenanceDue(
      [
        client({ id: 'pouco', equipments: bike(1900) }), // +100
        client({ id: 'avisado', equipments: bike(0), contactedAt: new Date('2026-12-01T00:00:00Z') }), // +2000
        client({ id: 'muito', equipments: bike(1000) }), // +1000
      ],
      new Date('2026-12-07T12:00:00Z')
    )
    expect(result.map((c) => c.id)).toEqual(['muito', 'pouco', 'avisado'])
    expect(result.map((c) => c.needsContact)).toEqual([true, true, false])
  })

  it('aviso com mais de 30 dias caduca: o cliente volta para a fila, com a data do último aviso', () => {
    const replacements = [{ componentKey: 'chain', replacedAtKm: 0 }, ...fresh(5000).slice(1)]
    const equipments = [{ id: 'e1', name: 'Speed', stravaGearId: 'b1', replacements, customComponents: [] }]
    const now = new Date('2026-12-07T12:00:00Z')
    const [recente] = buildMaintenanceDue([client({ equipments, contactedAt: new Date('2026-11-08T12:00:00Z') })], now)
    const [antigo] = buildMaintenanceDue([client({ equipments, contactedAt: new Date('2026-11-06T12:00:00Z') })], now)
    expect(recente.needsContact).toBe(false)
    expect(antigo.needsContact).toBe(true)
    expect(antigo.contactedAt).toBe('2026-11-06T12:00:00.000Z')
  })
})
