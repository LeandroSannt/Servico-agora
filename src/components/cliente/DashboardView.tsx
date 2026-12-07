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
      <div className="flex items-center justify-between pb-4 text-xs text-gray-400">
        <span>Serviço Agora</span>
        <form action="/api/cliente/logout" method="POST">
          <button type="submit" className="underline hover:text-gray-600">
            Sair
          </button>
        </form>
      </div>
    </main>
  )
}
