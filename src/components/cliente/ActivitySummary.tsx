'use client'

interface Activity {
  id: number
  name: string
  sportType: string
  startDate: string
  distanceKm: number
  movingTimeMin: number
  elevationGain: number
  avgSpeedKmh: number
  calories: number
}

interface Props {
  monthDistanceKm: number
  monthActivityCount: number
  monthCalories: number
  recentActivities: Activity[]
  connected: boolean
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h${m.toString().padStart(2, '0')}` : `${m}min`
}

export default function ActivitySummary({
  monthDistanceKm,
  monthActivityCount,
  monthCalories,
  recentActivities,
  connected,
}: Props) {
  if (!connected) return null

  const monthName = new Date().toLocaleDateString('pt-BR', { month: 'long' })

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-gray-700">Atividade recente</h2>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-gray-100 p-3 text-center">
          <p className="text-lg font-semibold text-gray-900">{Math.round(monthDistanceKm)} km</p>
          <p className="text-xs text-gray-500">em {monthName}</p>
        </div>
        <div className="rounded-lg border border-gray-100 p-3 text-center">
          <p className="text-lg font-semibold text-gray-900">{monthActivityCount}</p>
          <p className="text-xs text-gray-500">atividades</p>
        </div>
        <div className="rounded-lg border border-gray-100 p-3 text-center">
          <p className="text-lg font-semibold text-gray-900">{monthCalories.toLocaleString('pt-BR')}</p>
          <p className="text-xs text-gray-500">kcal</p>
        </div>
      </div>

      {recentActivities.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-medium text-gray-500">Últimas atividades</h3>
          {recentActivities.slice(0, 5).map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-lg border border-gray-50 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-gray-900">{a.name}</p>
                <p className="text-xs text-gray-500">
                  {formatDate(a.startDate)} · {a.distanceKm} km · {formatDuration(a.movingTimeMin)}
                </p>
              </div>
              <div className="shrink-0 text-right text-xs text-gray-500">
                <p>{a.avgSpeedKmh} km/h</p>
                <p>{a.elevationGain} m ↑</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
