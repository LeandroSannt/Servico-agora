import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'
import { cachedGearKm } from '@/lib/strava/order-replacements'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ equipmentId: string }> },
) {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { equipmentId } = await params
  const { label, thresholdKm, currentKm, icon } = await req.json()

  if (!label) {
    return NextResponse.json({ error: 'label is required' }, { status: 400 })
  }

  const equipment = await prisma.equipment.findFirst({
    where: { id: equipmentId, clientId: session.clientId },
    include: { client: { select: { stravaCachedGear: true } } },
  })

  if (!equipment) {
    return NextResponse.json({ error: 'Equipment not found' }, { status: 404 })
  }

  const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now()}`
  const alreadyRiddenKm = typeof currentKm === 'number' && currentKm > 0 ? currentKm : 0
  const bikeKm = cachedGearKm(equipment.client.stravaCachedGear, equipment.stravaGearId) ?? 0

  // O km rodado do componente é (km da bike - km da troca): a "troca" inicial fica
  // alreadyRiddenKm atrás do km atual, e o medidor passa a andar junto com os pedais.
  await prisma.$transaction([
    prisma.customComponent.create({
      data: {
        key,
        label,
        icon: icon || '🔩',
        thresholdKm: typeof thresholdKm === 'number' && thresholdKm > 0 ? thresholdKm : 0,
        equipmentId,
      },
    }),
    prisma.componentReplacement.create({
      data: { componentKey: key, replacedAtKm: bikeKm - alreadyRiddenKm, equipmentId },
    }),
  ])

  return NextResponse.json({ ok: true })
}
