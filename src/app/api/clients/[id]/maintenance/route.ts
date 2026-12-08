import { NextRequest, NextResponse } from 'next/server'
import { requireClientAccess } from '@/lib/equipments/client-access'
import { loadClientMaintenance } from '@/lib/strava/client-maintenance'

// GET /api/clients/[id]/maintenance - Km e componentes vencidos das bikes do cliente (Strava)
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { error } = await requireClientAccess(id)
    if (error) return error

    return NextResponse.json({ equipments: await loadClientMaintenance(id) })
  } catch (error) {
    console.error('Erro ao buscar manutenção do cliente:', error)
    return NextResponse.json({ error: 'Erro ao buscar manutenção do cliente' }, { status: 500 })
  }
}
