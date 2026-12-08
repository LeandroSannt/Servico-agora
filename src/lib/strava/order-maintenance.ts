import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { loadStravaSnapshot } from './snapshot'
import { MAINTENANCE_INTERVALS } from './maintenance-intervals'
import { buildOrderReplacements, renewedByEquipment, cachedGearKm, type MaintenanceLine } from './order-replacements'
import { planRecommendations } from './order-recommendations'

export interface OrderEquipmentKmItem {
  id: string
  name: string
  /** Km do Strava (cache de até 24h); null sem gear vinculado */
  suggestedKm: number | null
  /** Componentes que a OS zera neste equipamento */
  renews: { key: string; label: string; icon: string }[]
  /** Pede o km no balcão: tem Strava vinculado ou algum componente a zerar */
  askKm: boolean
  /** Recomendação já gravada nesta OS (ao finalizar de novo); vazio se não há */
  recommendation: string
}

/**
 * Equipamentos da OS confirmados ao finalizar: os que pedem km (Strava vinculado ou componente
 * a zerar) e, se o cliente usa a área do cliente, todos os demais, para a recomendação do
 * mecânico. OS de quem não usa nada disso devolve vazio e finaliza direto.
 */
export async function loadOrderEquipmentKm(orderId: string): Promise<OrderEquipmentKmItem[]> {
  const order = await prisma.serviceOrder.findUnique({
    where: { id: orderId },
    select: {
      client: {
        select: {
          id: true,
          passwordHash: true,
          stravaAthleteId: true,
          stravaCachedAt: true,
          stravaCachedGear: true,
          stravaCachedActivities: true,
        },
      },
      services: {
        select: {
          service: { select: { renewsComponents: true } },
          equipments: { select: { equipment: { select: { id: true, name: true, stravaGearId: true } } } },
        },
      },
      recommendations: { select: { equipmentId: true, text: true } },
    },
  })
  if (!order) return []
  // Sem acesso à área do cliente, a recomendação não teria onde aparecer
  const clientSeesRecommendations = !!order.client.passwordHash || order.client.stravaAthleteId !== null

  const equipments = Array.from(
    new Map(order.services.flatMap((s) => s.equipments).map((e) => [e.equipment.id, e.equipment])).values()
  )
  const renewed = renewedByEquipment(
    order.services.map((s) => ({
      renewsComponents: s.service?.renewsComponents ?? [],
      equipmentIds: s.equipments.map((e) => e.equipment.id),
    }))
  )

  // Só consulta o Strava se alguma bike da OS estiver vinculada; token inválido cai no cache gravado
  let gear: unknown = null
  if (equipments.some((e) => e.stravaGearId)) {
    const snapshot = await loadStravaSnapshot(order.client)
    gear = snapshot.gear.length > 0 ? snapshot.gear : order.client.stravaCachedGear
  }

  return equipments
    .map((e) => {
      const suggestedKm = cachedGearKm(gear, e.stravaGearId)
      const renews = MAINTENANCE_INTERVALS.filter((i) => renewed.get(e.id)?.includes(i.key)).map((i) => ({
        key: i.key,
        label: i.label,
        icon: i.icon,
      }))
      return {
        id: e.id,
        name: e.name,
        suggestedKm,
        renews,
        askKm: suggestedKm !== null || renews.length > 0,
        recommendation: order.recommendations.find((r) => r.equipmentId === e.id)?.text ?? '',
      }
    })
    .filter((e) => e.askKm || clientSeesRecommendations)
}

/**
 * Regrava o km dos equipamentos, as trocas de componente e as recomendações de uma OS
 * finalizada, a partir das linhas de serviço atuais. Roda ao finalizar e ao editar uma OS já
 * finalizada. `recommendations` (equipmentId -> texto) só vem do balcão ao finalizar.
 */
export async function syncOrderMaintenance(
  tx: Prisma.TransactionClient,
  orderId: string,
  kmByEquipment: Record<string, number> = {},
  recommendations: Record<string, string> = {}
) {
  const order = await tx.serviceOrder.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      finishedAt: true,
      services: {
        select: {
          service: { select: { renewsComponents: true } },
          equipments: { select: { equipmentId: true } },
        },
      },
    },
  })
  const lines: MaintenanceLine[] = order.services.map((s) => ({
    renewsComponents: s.service?.renewsComponents ?? [],
    equipmentIds: s.equipments.map((e) => e.equipmentId),
  }))
  const equipmentIds = Array.from(new Set(lines.flatMap((l) => l.equipmentIds)))

  await tx.orderEquipmentKm.deleteMany({ where: { orderId, equipmentId: { notIn: equipmentIds } } })
  for (const [equipmentId, km] of Object.entries(kmByEquipment)) {
    if (!equipmentIds.includes(equipmentId)) continue
    await tx.orderEquipmentKm.upsert({
      where: { orderId_equipmentId: { orderId, equipmentId } },
      create: { orderId, equipmentId, km },
      update: { km },
    })
  }
  const stored = await tx.orderEquipmentKm.findMany({ where: { orderId } })

  await tx.componentReplacement.deleteMany({ where: { orderId } })
  const replacements = buildOrderReplacements(
    lines,
    Object.fromEntries(stored.map((k) => [k.equipmentId, k.km]))
  )
  if (replacements.length > 0) {
    await tx.componentReplacement.createMany({
      data: replacements.map((r) => ({ ...r, orderId, replacedAt: order.finishedAt ?? new Date() })),
    })
  }

  // Recomendações: saem com o equipamento que saiu da OS; texto alterado volta a ficar em aberto
  await tx.orderRecommendation.deleteMany({ where: { orderId, equipmentId: { notIn: equipmentIds } } })
  const plan = planRecommendations(recommendations, equipmentIds)
  if (plan.remove.length > 0) {
    await tx.orderRecommendation.deleteMany({ where: { orderId, equipmentId: { in: plan.remove } } })
  }
  for (const { equipmentId, text } of plan.save) {
    const existing = await tx.orderRecommendation.findUnique({
      where: { orderId_equipmentId: { orderId, equipmentId } },
      select: { text: true },
    })
    if (existing?.text === text) continue
    await tx.orderRecommendation.upsert({
      where: { orderId_equipmentId: { orderId, equipmentId } },
      create: { orderId, equipmentId, text },
      update: { text, resolvedAt: null, createdAt: new Date() },
    })
  }
}
