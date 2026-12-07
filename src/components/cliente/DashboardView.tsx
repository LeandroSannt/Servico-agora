'use client'

import FinancialSummary from './FinancialSummary'
import EquipmentList from './EquipmentList'
import ActivitySummary from './ActivitySummary'
import ServiceHistory from './ServiceHistory'
import MaintenanceAlerts from './MaintenanceAlerts'

interface DashboardData {
  client: {
    name: string
    storeName: string
    companyName: string
    companyColor: string | null
  }
  stravaConnected: boolean
  stravaExpired?: boolean
  financialSummary: {
    totalSpent: number
    ordersCount: number
    yearSpent: number
    yearOrdersCount: number
    activePackages: number
    remainingUses: number
    costPerKm: number | null
  }
  equipment: {
    id: string
    name: string
    brand: string | null
    model: string | null
    tags: string[]
    totalDistanceKm: number | null
    retired: boolean
    serviceCount: number
    totalSpentOnEquipment: number
    lastServiceDate: string | null
  }[]
  maintenanceAlerts: {
    equipmentId: string
    equipmentName: string
    totalDistanceKm: number
    thresholdKm: number
  }[]
  activitySummary: {
    monthDistanceKm: number
    monthActivityCount: number
    monthCalories: number
  }
  recentActivities: {
    id: number
    name: string
    sportType: string
    startDate: string
    distanceKm: number
    movingTimeMin: number
    elevationGain: number
    avgSpeedKmh: number
    calories: number
    gearId: string | null
  }[]
  serviceHistory: {
    orderNumber: string
    status: string
    createdAt: string
    totalAmount: number
    isVipOrder: boolean
    services: { name: string; price: number; quantity: number; equipments: string[] }[]
    products: { name: string; quantity: number; unitPrice: number }[]
  }[]
}

interface Props {
  data: DashboardData
}

export default function DashboardView({ data }: Props) {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-3 py-4 sm:py-8">
      {/* Header */}
      <header className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Olá, {data.client.name.split(' ')[0]}</h1>
          <p className="text-sm text-gray-500">{data.client.companyName} — {data.client.storeName}</p>
        </div>
        {data.stravaConnected && (
          <span className="flex items-center gap-1 rounded-full bg-orange-50 px-2 py-1 text-xs font-medium text-orange-700">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
            </svg>
            Strava
          </span>
        )}
      </header>

      {data.stravaExpired && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
          </svg>
          <span>
            Sua conexão com o Strava expirou.{' '}
            <a href="/api/cliente/strava" className="font-medium underline hover:text-amber-900">
              Reconectar
            </a>
          </span>
        </div>
      )}

      <FinancialSummary {...data.financialSummary} />

      <EquipmentList equipment={data.equipment} />

      <MaintenanceAlerts alerts={data.maintenanceAlerts} />

      <ActivitySummary
        monthDistanceKm={data.activitySummary.monthDistanceKm}
        monthActivityCount={data.activitySummary.monthActivityCount}
        monthCalories={data.activitySummary.monthCalories}
        recentActivities={data.recentActivities}
        connected={data.stravaConnected}
      />

      <ServiceHistory serviceHistory={data.serviceHistory} />

      {/* Footer */}
      <div className="flex flex-col items-center gap-2 pb-4 text-xs text-gray-400">
        <div className="flex items-center gap-4">
          {data.stravaConnected && (
            <form action="/api/cliente/strava/disconnect" method="POST">
              <button
                type="submit"
                className="text-orange-600 underline hover:text-orange-800"
                onClick={(e) => {
                  if (!confirm('Deseja desconectar sua conta Strava?')) e.preventDefault()
                }}
              >
                Desconectar Strava
              </button>
            </form>
          )}
          <form action="/api/cliente/logout" method="POST">
            <button type="submit" className="underline hover:text-gray-600">
              Sair
            </button>
          </form>
        </div>
        <span>Serviço Agora</span>
      </div>
    </main>
  )
}
