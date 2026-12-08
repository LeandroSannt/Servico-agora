import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession, renewClientSessionIfStale } from '@/lib/strava/session'

export const dynamic = 'force-dynamic'

// GET /api/cliente/session - O painel chama ao abrir e quando a aba volta a ficar visível:
// confirma que a sessão ainda vale (401 manda o cliente para o login) e a renova por mais 30 dias.
export async function GET() {
  const session = await getClientSession()
  const client = session
    ? await prisma.client.findUnique({ where: { id: session.clientId }, select: { id: true } })
    : null
  if (!session || !client) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  await renewClientSessionIfStale(session)
  return NextResponse.json({ ok: true })
}
