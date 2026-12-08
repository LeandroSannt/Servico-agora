import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'

// POST /api/cliente/recommendations/[id]/resolve - Cliente marca a recomendação como resolvida
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params
  // updateMany com o dono no filtro: a recomendação de outro cliente simplesmente não casa
  const { count } = await prisma.orderRecommendation.updateMany({
    where: { id, resolvedAt: null, equipment: { clientId: session.clientId } },
    data: { resolvedAt: new Date() },
  })
  if (count === 0) {
    return NextResponse.json({ error: 'Recomendação não encontrada' }, { status: 404 })
  }

  return NextResponse.json({ ok: true })
}
