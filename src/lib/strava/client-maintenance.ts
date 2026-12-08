import prisma from '@/lib/prisma'
import { loadStravaSnapshot } from './snapshot'
import { cachedGearKm } from './order-replacements'
import { equipmentAlerts, type ComponentAlert } from './equipment-alerts'

export interface EquipmentMaintenance {
  id: string
  name: string
  /** Km do Strava; null para equipamento sem Strava que só aparece pela recomendação em aberto */
  totalKm: number | null
  alerts: ComponentAlert[]
  /** Recomendações do mecânico ainda em aberto, mais recentes primeiro */
  recommendations: { id: string; text: string; orderNumber: string; createdAt: string }[]
}

/**
 * O que a loja vê ao abrir a OS: km atual e componentes em atenção/vencidos das bikes com Strava
 * vinculado, e as recomendações em aberto de qualquer equipamento. Cliente sem nada disso
 * devolve vazio, sem consultar o Strava.
 */
export async function loadClientMaintenance(clientId: string): Promise<EquipmentMaintenance[]> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      stravaCachedAt: true,
      stravaCachedGear: true,
      stravaCachedActivities: true,
      equipments: {
        where: {
          isActive: true,
          OR: [{ stravaGearId: { not: null } }, { recommendations: { some: { resolvedAt: null } } }],
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          stravaGearId: true,
          componentReplacements: {
            select: { componentKey: true, replacedAtKm: true },
            orderBy: { replacedAt: 'desc' },
          },
          customComponents: { select: { key: true, label: true, icon: true, thresholdKm: true } },
          recommendations: {
            where: { resolvedAt: null },
            select: { id: true, text: true, createdAt: true, order: { select: { orderNumber: true } } },
            orderBy: { createdAt: 'desc' },
          },
        },
      },
    },
  })
  if (!client || client.equipments.length === 0) return []

  // Token inválido cai no cache gravado: o km antigo ainda serve de referência no balcão
  let gear: unknown = null
  if (client.equipments.some((eq) => eq.stravaGearId)) {
    const snapshot = await loadStravaSnapshot(client)
    gear = snapshot.gear.length > 0 ? snapshot.gear : client.stravaCachedGear
  }

  return client.equipments.flatMap((eq) => {
    const totalKm = cachedGearKm(gear, eq.stravaGearId)
    const recommendations = eq.recommendations.map((r) => ({
      id: r.id,
      text: r.text,
      orderNumber: r.order.orderNumber,
      createdAt: r.createdAt.toISOString(),
    }))
    if (totalKm === null && recommendations.length === 0) return []
    const replacements: Record<string, number> = {}
    for (const cr of eq.componentReplacements) {
      if (!(cr.componentKey in replacements)) replacements[cr.componentKey] = cr.replacedAtKm
    }
    return [
      {
        id: eq.id,
        name: eq.name,
        totalKm,
        alerts: totalKm === null ? [] : equipmentAlerts(totalKm, replacements, eq.customComponents),
        recommendations,
      },
    ]
  })
}
