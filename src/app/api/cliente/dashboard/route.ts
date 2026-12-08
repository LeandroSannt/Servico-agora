import { NextResponse } from 'next/server'
import { getClientSession } from '@/lib/strava/session'
import { loadDashboardData } from '@/lib/strava/dashboard-data'

export async function GET() {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const data = await loadDashboardData(session.clientId)
  if (!data) {
    // Cadastro apagado: a sessão não vale mais
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  return NextResponse.json(data)
}
