import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireClientAccess } from '@/lib/equipments/client-access'

// POST /api/clients/[id]/maintenance/contacted - Registra que a loja avisou o cliente agora
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { error } = await requireClientAccess(id, 'editar')
    if (error) return error

    const { maintenanceContactedAt } = await prisma.client.update({
      where: { id },
      data: { maintenanceContactedAt: new Date() },
      select: { maintenanceContactedAt: true },
    })
    return NextResponse.json({ contactedAt: maintenanceContactedAt })
  } catch (error) {
    console.error('Erro ao registrar aviso de manutenção:', error)
    return NextResponse.json({ error: 'Erro ao registrar aviso de manutenção' }, { status: 500 })
  }
}
