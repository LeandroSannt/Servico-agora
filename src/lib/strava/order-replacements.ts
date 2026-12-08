import { MAINTENANCE_INTERVALS } from './maintenance-intervals'

const VALID_KEYS = new Set(MAINTENANCE_INTERVALS.map((i) => i.key))

export interface MaintenanceLine {
  renewsComponents: string[]
  equipmentIds: string[]
}

/** Componentes que a OS renova em cada equipamento, sem repetir. */
export function renewedByEquipment(lines: MaintenanceLine[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const line of lines) {
    const keys = line.renewsComponents.filter((k) => VALID_KEYS.has(k))
    if (keys.length === 0) continue
    for (const equipmentId of line.equipmentIds) {
      const current = map.get(equipmentId) ?? []
      for (const key of keys) if (!current.includes(key)) current.push(key)
      map.set(equipmentId, current)
    }
  }
  return map
}

/** Trocas a gravar ao finalizar a OS. Equipamento sem km conhecido fica de fora. */
export function buildOrderReplacements(lines: MaintenanceLine[], kmByEquipment: Record<string, number>) {
  const replacements: { equipmentId: string; componentKey: string; replacedAtKm: number }[] = []
  renewedByEquipment(lines).forEach((keys, equipmentId) => {
    const km = kmByEquipment[equipmentId]
    if (km === undefined) return
    for (const componentKey of keys) replacements.push({ equipmentId, componentKey, replacedAtKm: km })
  })
  return replacements
}

/** Km rodado desde a última troca. Sem km da bike (sem Strava), conta a partir de zero. */
export function kmSinceReplacement(bikeKm: number | null, lastReplacedAtKm: number | undefined): number {
  if (lastReplacedAtKm === undefined) return 0
  return Math.max(0, (bikeKm ?? 0) - lastReplacedAtKm)
}

/** Km de um gear no cache do Strava (JSON gravado no cliente); null se não houver. */
export function cachedGearKm(cachedGear: unknown, stravaGearId: string | null): number | null {
  if (!stravaGearId || !Array.isArray(cachedGear)) return null
  const gear = cachedGear.find((g) => g?.id === stravaGearId)
  return typeof gear?.distance === 'number' ? gear.distance / 1000 : null
}
