import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireClientAccess } from '@/lib/equipments/client-access'

// PATCH /api/clients/[id]/recommendations/[recommendationId] - A loja dá baixa na recomendação
export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; recommendationId: string }> }
) {
  try {
    const { id, recommendationId } = await params
    const { error } = await requireClientAccess(id, 'editar')
    if (error) return error

    // O cliente vai no filtro: recomendação de outro cliente não casa
    const { count } = await prisma.orderRecommendation.updateMany({
      where: { id: recommendationId, resolvedAt: null, equipment: { clientId: id } },
      data: { resolvedAt: new Date() },
    })
    if (count === 0) {
      return NextResponse.json({ error: 'Recomendação não encontrada' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Erro ao dar baixa na recomendação:', error)
    return NextResponse.json({ error: 'Erro ao dar baixa na recomendação' }, { status: 500 })
  }
}
