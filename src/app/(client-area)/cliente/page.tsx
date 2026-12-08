import { redirect } from 'next/navigation'
import { getClientSession } from '@/lib/strava/session'
import { loadDashboardData } from '@/lib/strava/dashboard-data'
import DashboardView from '@/components/cliente/DashboardView'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Área do Cliente' }

export default async function ClientDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ strava?: string }>
}) {
  const session = await getClientSession()
  if (!session) redirect('/cliente/login')

  const data = await loadDashboardData(session.clientId)
  // Cadastro apagado: a sessão não vale mais
  if (!data) redirect('/cliente/login?error=session_expired')

  // Resultado de conectar/desconectar o Strava pelo painel
  const { strava } = await searchParams

  return <DashboardView initialData={data} stravaResult={strava} />
}
