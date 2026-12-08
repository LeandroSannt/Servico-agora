import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'
import { clientEquipmentSchema, unlinkedStravaBikes, MAX_CLIENT_EQUIPMENTS } from '@/lib/strava/client-equipment'

// POST /api/cliente/equipment - O cliente cadastra um equipamento dele (o mesmo cadastro que a
// loja vê). Pode já ligar a uma bike do Strava para o km aparecer.
export async function POST(req: NextRequest) {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const parsed = clientEquipmentSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Dados inválidos' }, { status: 400 })
  }
  const { stravaGearId, ...fields } = parsed.data

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: {
      stravaCachedGear: true,
      equipments: { where: { isActive: true }, select: { stravaGearId: true } },
    },
  })
  if (!client) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (client.equipments.length >= MAX_CLIENT_EQUIPMENTS) {
    return NextResponse.json(
      { error: `Limite de ${MAX_CLIENT_EQUIPMENTS} equipamentos atingido. Fale com a loja.` },
      { status: 400 }
    )
  }
  // Só vale bike do Strava do próprio cliente que ainda não está em outro equipamento
  if (stravaGearId && !unlinkedStravaBikes(client.stravaCachedGear, client.equipments).some((b) => b.id === stravaGearId)) {
    return NextResponse.json({ error: 'Essa bike do Strava não está disponível para vincular.' }, { status: 400 })
  }

  const equipment = await prisma.equipment.create({
    data: { ...fields, stravaGearId, clientId: session.clientId },
    select: { id: true },
  })
  return NextResponse.json({ id: equipment.id }, { status: 201 })
}
