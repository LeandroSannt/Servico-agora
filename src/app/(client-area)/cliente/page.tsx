import { redirect } from 'next/navigation'
import { getClientSession } from '@/lib/strava/session'
import { loadDashboardData } from '@/lib/strava/dashboard-data'
import DashboardView from '@/components/cliente/DashboardView'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Área do Cliente' }

export default async function ClientDashboardPage() {
  const session = await getClientSession()
  if (!session) redirect('/cliente/login')

  const data = await loadDashboardData(session.clientId)
  if (!data) redirect('/cliente/login')

  return <DashboardView data={data} />
}
