import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ equipmentId: string }> },
) {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { equipmentId } = await params
  const { componentKey, currentKm } = await req.json()

  if (!componentKey || typeof currentKm !== 'number') {
    return NextResponse.json({ error: 'componentKey and currentKm are required' }, { status: 400 })
  }

  const equipment = await prisma.equipment.findFirst({
    where: { id: equipmentId, clientId: session.clientId },
  })

  if (!equipment) {
    return NextResponse.json({ error: 'Equipment not found' }, { status: 404 })
  }

  await prisma.componentReplacement.create({
    data: {
      componentKey,
      replacedAtKm: currentKm,
      equipmentId,
    },
  })

  return NextResponse.json({ ok: true })
}
