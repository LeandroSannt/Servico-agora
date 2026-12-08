import { NextRequest, NextResponse } from 'next/server'
import { requireOrderAccess } from '@/lib/orders/access'
import { loadOrderEquipmentKm } from '@/lib/strava/order-maintenance'

// GET /api/orders/[id]/equipment-km - Equipamentos que pedem km ao finalizar a OS
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { error } = await requireOrderAccess(id)
    if (error) return error

    return NextResponse.json({ equipments: await loadOrderEquipmentKm(id) })
  } catch (error) {
    console.error('Erro ao buscar km dos equipamentos da OS:', error)
    return NextResponse.json({ error: 'Erro ao buscar km dos equipamentos' }, { status: 500 })
  }
}
