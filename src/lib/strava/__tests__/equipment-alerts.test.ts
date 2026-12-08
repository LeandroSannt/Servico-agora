import { describe, it, expect } from 'vitest'
import { equipmentAlerts } from '../equipment-alerts'

// Tudo trocado no km atual: nenhum componente padrão em alerta
const allFresh = (km: number) => ({
  chain: km,
  tires: km,
  brake_pads: km,
  cassette: km,
  cables: km,
  bar_tape: km,
  general_service: km,
})

describe('equipmentAlerts', () => {
  it('não devolve nada quando tudo está abaixo de 80% do intervalo', () => {
    expect(equipmentAlerts(5000, allFresh(5000), [])).toEqual([])
  })

  it('marca atenção a partir de 80% e vencido a partir de 100% do intervalo', () => {
    const alerts = equipmentAlerts(
      5000,
      { ...allFresh(5000), chain: 2600, brake_pads: 3000 }, // corrente 2400/3000, pastilhas 2000/2000
      []
    )
    expect(alerts).toEqual([
      { key: 'chain', label: 'Corrente', icon: '⛓️', kmSince: 2400, thresholdKm: 3000, status: 'warning' },
      { key: 'brake_pads', label: 'Pastilhas de freio', icon: '🛑', kmSince: 2000, thresholdKm: 2000, status: 'overdue' },
    ])
  })

  it('componente padrão sem troca registrada conta o km total da bike', () => {
    const alerts = equipmentAlerts(2500, {}, [])
    expect(alerts.find((a) => a.key === 'general_service')).toMatchObject({ kmSince: 2500, status: 'overdue' })
    expect(alerts.find((a) => a.key === 'chain')).toMatchObject({ kmSince: 2500, status: 'warning' })
    expect(alerts.find((a) => a.key === 'cassette')).toBeUndefined()
  })

  it('inclui componente personalizado com limite, pelo km desde a última troca', () => {
    const custom = [{ key: 'custom_pneu', label: 'Pneu Pirelli', icon: '🛞', thresholdKm: 1000 }]
    expect(equipmentAlerts(5000, { ...allFresh(5000), custom_pneu: 4100 }, custom)).toEqual([
      { key: 'custom_pneu', label: 'Pneu Pirelli', icon: '🛞', kmSince: 900, thresholdKm: 1000, status: 'warning' },
    ])
    expect(equipmentAlerts(5000, { ...allFresh(5000), custom_pneu: 3900 }, custom)[0]).toMatchObject({
      kmSince: 1100,
      status: 'overdue',
    })
  })

  it('ignora componente personalizado sem limite ou abaixo de 80%', () => {
    expect(
      equipmentAlerts(5000, { ...allFresh(5000), a: 0, b: 4900 }, [
        { key: 'a', label: 'Sem limite', icon: '🔩', thresholdKm: 0 },
        { key: 'b', label: 'Novo', icon: '🔩', thresholdKm: 1000 },
      ])
    ).toEqual([])
  })
})
