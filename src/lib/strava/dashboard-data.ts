import prisma from '@/lib/prisma'
import { loadStravaSnapshot } from './snapshot'
import { equipmentAlerts } from './equipment-alerts'
import { kmSinceReplacement } from './order-replacements'
import { isActiveForClient } from './active-orders'
import { unlinkedStravaBikes } from './client-equipment'
import { buildProgressSteps } from '@/lib/orders/progress'

export async function loadDashboardData(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      store: {
        include: {
          company: {
            select: { id: true, name: true, primaryColor: true, phone: true },
          },
        },
      },
      serviceOrders: {
        include: {
          services: {
            include: {
              equipments: {
                include: { equipment: { select: { id: true, name: true } } },
              },
            },
          },
          products: true,
          equipmentKms: true,
        },
        orderBy: { createdAt: 'desc' as const },
      },
      packages: {
        where: { status: 'ACTIVE' },
        include: { usages: { select: { quantity: true } } },
      },
      equipments: {
        where: { isActive: true },
        include: {
          tags: true,
          componentReplacements: {
            include: { order: { select: { orderNumber: true } } },
            orderBy: { replacedAt: 'desc' as const },
          },
          customComponents: true,
          recommendations: {
            where: { resolvedAt: null },
            include: { order: { select: { orderNumber: true } } },
            orderBy: { createdAt: 'desc' as const },
          },
          orderServices: {
            include: {
              orderService: {
                include: { order: { select: { createdAt: true, orderNumber: true } } },
              },
            },
            orderBy: { orderService: { createdAt: 'desc' as const } },
          },
        },
      },
    },
  })

  if (!client) return null

  const hadStravaLinked = !!client.stravaAthleteId

  // Financial
  const nonVipOrders = client.serviceOrders.filter((o) => !o.isVipOrder)
  const thisYear = new Date().getFullYear()
  const yearOrders = nonVipOrders.filter((o) => o.createdAt.getFullYear() === thisYear)
  const totalSpent = nonVipOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0)
  const yearSpent = yearOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0)
  const activePackages = client.packages.length
  const remainingUses = client.packages.reduce((sum, p) => {
    const used = p.usages.reduce((s, u) => s + u.quantity, 0)
    return sum + Math.max(0, p.quantity - used)
  }, 0)

  // Strava (cache: 1 request/dia por cliente)
  const {
    connected: stravaConnected,
    gear: stravaGear,
    activities: recentActivities,
    profileUrl: freshProfileUrl,
  } = await loadStravaSnapshot(client)

  const totalStravaKm = stravaGear.reduce((sum, g) => sum + g.distance, 0) / 1000

  const equipment = client.equipments.map((eq) => {
    const gear = eq.stravaGearId ? stravaGear.find((g) => g.id === eq.stravaGearId) : null
    const lastServiceOrder = eq.orderServices[0]?.orderService?.order
    const serviceCount = eq.orderServices.length
    const totalSpentOnEquipment = eq.orderServices.reduce((sum, ose) => {
      const os = ose.orderService
      return sum + Number(os.price) * os.quantity
    }, 0)
    const gearDistanceKm = gear ? gear.distance / 1000 : null

    // Troca mais recente de cada componente; shopOrders marca as que vieram de uma OS
    const replacements: Record<string, number> = {}
    const shopOrders: Record<string, string> = {}
    for (const cr of eq.componentReplacements) {
      if (!(cr.componentKey in replacements)) {
        replacements[cr.componentKey] = cr.replacedAtKm
        if (cr.order) shopOrders[cr.componentKey] = cr.order.orderNumber
      }
    }

    return {
      id: eq.id,
      name: eq.name,
      brand: eq.brand,
      model: eq.model,
      tags: eq.tags.map((t) => t.label),
      linkedToStrava: !!eq.stravaGearId,
      totalDistanceKm: gearDistanceKm,
      retired: gear?.retired ?? false,
      serviceCount,
      totalSpentOnEquipment,
      lastServiceDate: lastServiceOrder?.createdAt?.toISOString() ?? null,
      componentReplacements: replacements,
      componentShopOrders: shopOrders,
      customComponents: eq.customComponents.map((cc) => ({
        key: cc.key,
        label: cc.label,
        icon: cc.icon,
        thresholdKm: cc.thresholdKm,
        currentKm: kmSinceReplacement(gearDistanceKm, replacements[cc.key]),
      })),
    }
  })

  const maintenanceAlerts = equipment
    .filter((eq) => eq.totalDistanceKm !== null && !eq.retired)
    .flatMap((eq) => {
      const allAlerts = equipmentAlerts(eq.totalDistanceKm!, eq.componentReplacements, eq.customComponents)
      if (allAlerts.length === 0) return []
      return [{
        equipmentId: eq.id,
        equipmentName: eq.name,
        totalDistanceKm: eq.totalDistanceKm!,
        components: allAlerts,
      }]
    })

  // Recomendações do mecânico ainda em aberto, mais recentes primeiro
  const recommendations = client.equipments
    .flatMap((eq) =>
      eq.recommendations.map((r) => ({
        id: r.id,
        equipmentName: eq.name,
        text: r.text,
        orderNumber: r.order.orderNumber,
        createdAt: r.createdAt.toISOString(),
      }))
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const now = new Date()

  // OS na oficina agora (ou pronta há poucos dias), para o topo do painel
  const activeOrders = client.serviceOrders
    .filter((order) => isActiveForClient(order, now))
    .map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      pausedReason: order.pausedReason,
      steps: buildProgressSteps({
        status: order.status,
        createdAt: order.createdAt.toISOString(),
        finishedAt: order.finishedAt?.toISOString() ?? null,
        paidAt: order.paidAt?.toISOString() ?? null,
      }),
      services: order.services.map((s) => s.serviceName),
      equipments: Array.from(new Set(order.services.flatMap((s) => s.equipments.map((e) => e.equipment.name)))),
    }))

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const monthActivities = recentActivities.filter((a) => new Date(a.start_date_local) >= monthStart)
  const monthDistanceKm = Math.round(monthActivities.reduce((sum, a) => sum + a.distance / 1000, 0) * 10) / 10
  const monthCalories = Math.round(monthActivities.reduce((sum, a) => sum + (a.calories || 0), 0))

  const serviceHistory = client.serviceOrders.slice(0, 20).map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    totalAmount: Number(order.totalAmount),
    isVipOrder: order.isVipOrder,
    // Equipamentos da OS sem repetir, com o km registrado ao finalizar
    equipments: Array.from(
      new Map(order.services.flatMap((s) => s.equipments).map((e) => [e.equipment.id, e.equipment.name]))
    ).map(([id, name]) => ({
      name,
      km: order.equipmentKms.find((k) => k.equipmentId === id)?.km ?? null,
    })),
    services: order.services.map((s) => ({
      name: s.serviceName,
      price: Number(s.price),
      quantity: s.quantity,
      equipments: s.equipments.map((e) => e.equipment.name),
    })),
    products: order.products.map((p) => ({
      name: p.name,
      quantity: p.quantity,
      unitPrice: Number(p.unitPrice),
    })),
  }))

  return {
    client: {
      name: client.name,
      storeName: client.store.name,
      companyName: client.store.company.name,
      companyColor: client.store.company.primaryColor,
      // Para o "Agendar na loja": telefone da loja, ou o da empresa se a loja não tem
      storePhone: client.store.phone || client.store.company.phone || null,
      // Foto do Strava: a recém-lida, ou a guardada; some junto com a conexão
      photoUrl: stravaConnected
        ? freshProfileUrl !== undefined
          ? freshProfileUrl
          : client.stravaProfileUrl
        : null,
    },
    stravaConnected,
    stravaExpired: hadStravaLinked && !stravaConnected,
    financialSummary: {
      totalSpent,
      ordersCount: nonVipOrders.length,
      yearSpent,
      yearOrdersCount: yearOrders.length,
      activePackages,
      remainingUses,
      costPerKm: totalStravaKm > 0 ? totalSpent / totalStravaKm : null,
    },
    equipment,
    // Bikes do Strava ainda sem equipamento: o cliente pode cadastrar ou vincular a partir delas
    stravaBikes: stravaConnected ? unlinkedStravaBikes(stravaGear, client.equipments) : [],
    activeOrders,
    maintenanceAlerts,
    recommendations,
    activitySummary: { monthDistanceKm, monthActivityCount: monthActivities.length, monthCalories },
    recentActivities: recentActivities.slice(0, 10).map((a) => ({
      id: a.id,
      name: a.name,
      sportType: a.sport_type,
      startDate: a.start_date_local,
      distanceKm: Math.round((a.distance / 1000) * 100) / 100,
      movingTimeMin: Math.round(a.moving_time / 60),
      elevationGain: Math.round(a.total_elevation_gain),
      avgSpeedKmh: Math.round(a.average_speed * 3.6 * 10) / 10,
      calories: a.calories || 0,
      gearId: a.gear_id,
    })),
    serviceHistory,
  }
}
