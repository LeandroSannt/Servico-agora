import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'
import { unlinkedStravaBikes } from '@/lib/strava/client-equipment'

// POST /api/cliente/equipment/[equipmentId]/strava-bike - O cliente liga um equipamento que
// ainda não tem km (ex.: cadastrado pela loja) a uma bike do Strava dele.
export async function POST(req: NextRequest, { params }: { params: Promise<{ equipmentId: string }> }) {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { equipmentId } = await params
  const body = await req.json().catch(() => null)
  const stravaGearId = typeof body?.stravaGearId === 'string' ? body.stravaGearId : ''

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: {
      stravaCachedGear: true,
      equipments: { where: { isActive: true }, select: { id: true, stravaGearId: true } },
    },
  })
  const equipment = client?.equipments.find((e) => e.id === equipmentId)
  if (!client || !equipment) {
    return NextResponse.json({ error: 'Equipamento não encontrado' }, { status: 404 })
  }
  // Trocar um vínculo que já existe mudaria o km de todos os componentes: isso fica com a loja
  if (equipment.stravaGearId) {
    return NextResponse.json({ error: 'Este equipamento já está vinculado a uma bike do Strava.' }, { status: 400 })
  }
  if (!unlinkedStravaBikes(client.stravaCachedGear, client.equipments).some((b) => b.id === stravaGearId)) {
    return NextResponse.json({ error: 'Essa bike do Strava não está disponível para vincular.' }, { status: 400 })
  }

  await prisma.equipment.update({ where: { id: equipmentId }, data: { stravaGearId } })
  return NextResponse.json({ ok: true })
}
