/**
 * Clientes com componente vencido, para a loja avisar. Lógica pura: trabalha só com o km que
 * já está no cache do Strava de cada cliente (a lista nunca consulta o Strava).
 */
import { equipmentAlerts, type ComponentAlert } from './equipment-alerts'

/** Depois desse prazo o aviso caduca e o cliente volta para a fila de quem falta avisar */
export const CONTACT_VALID_DAYS = 30

export interface DueEquipmentRow {
  id: string
  name: string
  stravaGearId: string | null
  /** Trocas do equipamento, da mais recente para a mais antiga */
  replacements: { componentKey: string; replacedAtKm: number }[]
  customComponents: { key: string; label: string; icon: string; thresholdKm: number }[]
}

export interface DueClientRow {
  id: string
  name: string
  phone: string
  storeName: string
  cachedGear: unknown
  kmUpdatedAt: Date | null
  contactedAt: Date | null
  equipments: DueEquipmentRow[]
}

export interface MaintenanceDueClient {
  id: string
  name: string
  phone: string
  storeName: string
  /** Quando o km foi lido do Strava pela última vez (ISO) */
  kmUpdatedAt: string | null
  /** Último aviso de manutenção registrado pela loja (ISO) */
  contactedAt: string | null
  /** true se nunca foi avisado ou se o último aviso já caducou */
  needsContact: boolean
  bikes: { id: string; name: string; totalKm: number; overdue: ComponentAlert[] }[]
  /** Maior km além do intervalo entre os componentes vencidos (ordena a lista) */
  worstOverKm: number
}

/** Km da bike no cache; null se não está lá ou foi aposentada no Strava. */
function activeGearKm(cachedGear: unknown, stravaGearId: string | null): number | null {
  if (!stravaGearId || !Array.isArray(cachedGear)) return null
  const gear = cachedGear.find((g) => g?.id === stravaGearId)
  if (!gear || gear.retired === true || typeof gear.distance !== 'number') return null
  return gear.distance / 1000
}

export function buildMaintenanceDue(clients: DueClientRow[], now: Date = new Date()): MaintenanceDueClient[] {
  const contactValidSince = now.getTime() - CONTACT_VALID_DAYS * 24 * 60 * 60 * 1000
  const due = clients.flatMap((client) => {
    const bikes = client.equipments.flatMap((eq) => {
      const totalKm = activeGearKm(client.cachedGear, eq.stravaGearId)
      if (totalKm === null) return []
      const latest: Record<string, number> = {}
      for (const r of eq.replacements) {
        if (!(r.componentKey in latest)) latest[r.componentKey] = r.replacedAtKm
      }
      const overdue = equipmentAlerts(totalKm, latest, eq.customComponents).filter((a) => a.status === 'overdue')
      return overdue.length > 0 ? [{ id: eq.id, name: eq.name, totalKm, overdue }] : []
    })
    if (bikes.length === 0) return []
    return [
      {
        id: client.id,
        name: client.name,
        phone: client.phone,
        storeName: client.storeName,
        kmUpdatedAt: client.kmUpdatedAt?.toISOString() ?? null,
        contactedAt: client.contactedAt?.toISOString() ?? null,
        needsContact: !client.contactedAt || client.contactedAt.getTime() < contactValidSince,
        bikes,
        worstOverKm: Math.max(...bikes.flatMap((b) => b.overdue.map((o) => o.kmSince - o.thresholdKm))),
      },
    ]
  })

  // Quem falta avisar primeiro; em cada grupo, quem mais passou do intervalo
  return due.sort((a, b) => Number(b.needsContact) - Number(a.needsContact) || b.worstOverKm - a.worstOverKm)
}
