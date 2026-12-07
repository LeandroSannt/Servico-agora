import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'
import { ensureStravaToken } from '@/lib/strava/ensure-token'
import { fetchAthleteGear, fetchAthleteActivities } from '@/lib/strava/api'
import type { StravaGear, StravaActivity } from '@/lib/strava/types'

export async function GET() {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    include: {
      store: {
        include: {
          company: {
            select: { id: true, name: true, logoUrl: true, logoMimeType: true, logoUpdatedAt: true, primaryColor: true },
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
        },
        orderBy: { createdAt: 'desc' },
      },
      packages: {
        where: { status: 'ACTIVE' },
        include: { usages: { select: { quantity: true } } },
      },
      equipments: {
        where: { isActive: true },
        include: {
          tags: true,
          orderServices: {
            include: {
              orderService: {
                include: { order: { select: { createdAt: true, orderNumber: true } } },
              },
            },
            orderBy: { orderService: { createdAt: 'desc' } },
          },
        },
      },
    },
  })

  if (!client) {
    return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })
  }

  // Financial summary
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

  // Strava data
  let stravaGear: StravaGear[] = []
  let recentActivities: StravaActivity[] = []
  let stravaConnected = false

  const tokenResult = await ensureStravaToken(client.id)
  if (tokenResult) {
    stravaConnected = true
    try {
      const [gear, activities] = await Promise.all([
        fetchAthleteGear(tokenResult.accessToken),
        fetchAthleteActivities(tokenResult.accessToken, { per_page: 15 }),
      ])
      stravaGear = gear
      recentActivities = activities
    } catch (err) {
      console.error('Failed to fetch Strava data:', err)
    }
  }

  // Merge equipment with Strava gear
  const totalStravaKm = stravaGear.reduce((sum, g) => sum + g.distance, 0) / 1000

  const equipment = client.equipments.map((eq) => {
    const gear = eq.stravaGearId
      ? stravaGear.find((g) => g.id === eq.stravaGearId)
      : null

    const lastServiceOrder = eq.orderServices[0]?.orderService?.order
    const serviceCount = eq.orderServices.length
    const totalSpentOnEquipment = eq.orderServices.reduce((sum, ose) => {
      const os = ose.orderService
      return sum + Number(os.price) * os.quantity
    }, 0)

    const gearDistanceKm = gear ? gear.distance / 1000 : null

    return {
      id: eq.id,
      name: eq.name,
      brand: eq.brand,
      model: eq.model,
      stravaGearId: eq.stravaGearId,
      tags: eq.tags.map((t) => t.label),
      totalDistanceKm: gearDistanceKm,
      retired: gear?.retired ?? false,
      serviceCount,
      totalSpentOnEquipment,
      lastServiceDate: lastServiceOrder?.createdAt ?? null,
      lastServiceOrderNumber: lastServiceOrder?.orderNumber ?? null,
    }
  })

  // Maintenance alerts: equipment with Strava km and no service in the last 2000 km
  const MAINTENANCE_THRESHOLD_KM = 2000
  const maintenanceAlerts = equipment
    .filter((eq) => eq.totalDistanceKm !== null && eq.totalDistanceKm > MAINTENANCE_THRESHOLD_KM && !eq.retired)
    .map((eq) => ({
      equipmentId: eq.id,
      equipmentName: eq.name,
      totalDistanceKm: eq.totalDistanceKm!,
      thresholdKm: MAINTENANCE_THRESHOLD_KM,
    }))

  // Activity summary
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const monthActivities = recentActivities.filter(
    (a) => new Date(a.start_date_local) >= monthStart
  )
  const monthDistanceKm = monthActivities.reduce((sum, a) => sum + a.distance / 1000, 0)
  const monthCalories = monthActivities.reduce((sum, a) => sum + a.calories, 0)

  // Service history (most recent 20)
  const serviceHistory = client.serviceOrders.slice(0, 20).map((order) => ({
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt,
    totalAmount: Number(order.totalAmount),
    isVipOrder: order.isVipOrder,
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

  return NextResponse.json({
    client: {
      name: client.name,
      storeName: client.store.name,
      companyName: client.store.company.name,
      companyColor: client.store.company.primaryColor,
    },
    stravaConnected,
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
    maintenanceAlerts,
    activitySummary: {
      monthDistanceKm: Math.round(monthDistanceKm * 10) / 10,
      monthActivityCount: monthActivities.length,
      monthCalories: Math.round(monthCalories),
    },
    recentActivities: recentActivities.slice(0, 10).map((a) => ({
      id: a.id,
      name: a.name,
      sportType: a.sport_type,
      startDate: a.start_date_local,
      distanceKm: Math.round((a.distance / 1000) * 100) / 100,
      movingTimeMin: Math.round(a.moving_time / 60),
      elevationGain: Math.round(a.total_elevation_gain),
      avgSpeedKmh: Math.round(a.average_speed * 3.6 * 10) / 10,
      calories: a.calories,
      gearId: a.gear_id,
    })),
    serviceHistory,
  })
}
