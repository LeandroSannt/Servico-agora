import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAuth } from '@/lib/auth-utils'
import { storeScopeWhere } from '@/lib/store-scope'
import { buildMaintenanceDue } from '@/lib/strava/maintenance-due'

// GET /api/clients/maintenance-due - Clientes com componente vencido, para a loja avisar.
// Usa só o km já guardado no cache do Strava de cada cliente: abrir a lista não consulta o Strava.
export async function GET() {
  try {
    const { user, error } = await requireAuth()
    if (error) return error

    const linkedBike = { isActive: true, stravaGearId: { not: null } }
    const clients = await prisma.client.findMany({
      where: { ...storeScopeWhere(user!), equipments: { some: linkedBike } },
      select: {
        id: true,
        name: true,
        phone: true,
        stravaCachedGear: true,
        stravaCachedAt: true,
        maintenanceContactedAt: true,
        store: { select: { name: true } },
        equipments: {
          where: linkedBike,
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
          },
        },
      },
    })

    return NextResponse.json({
      clients: buildMaintenanceDue(
        clients.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          storeName: c.store.name,
          cachedGear: c.stravaCachedGear,
          kmUpdatedAt: c.stravaCachedAt,
          contactedAt: c.maintenanceContactedAt,
          equipments: c.equipments.map((e) => ({
            id: e.id,
            name: e.name,
            stravaGearId: e.stravaGearId,
            replacements: e.componentReplacements,
            customComponents: e.customComponents,
          })),
        }))
      ),
    })
  } catch (error) {
    console.error('Erro ao listar manutenção vencida:', error)
    return NextResponse.json({ error: 'Erro ao listar manutenção vencida' }, { status: 500 })
  }
}
