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

  const stats = [
    { value: `${Math.round(monthDistanceKm)}`, unit: 'km', label: `em ${monthName}` },
    { value: `${monthActivityCount}`, unit: '', label: 'atividades' },
    { value: monthCalories > 0 ? monthCalories.toLocaleString('pt-BR') : '—', unit: monthCalories > 0 ? 'kcal' : '', label: 'calorias' },
  ]

  return (
    <section className="rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-[#FC4C02]" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
          </svg>
          Atividade recente
        </h2>
      </div>

      <div className="grid grid-cols-3 divide-x divide-gray-100 border-b border-gray-100">
        {stats.map((s) => (
          <div key={s.label} className="px-3 py-4 text-center">
            <p className="text-xl font-bold tabular-nums text-gray-900">
              {s.value}
              {s.unit && <span className="ml-0.5 text-xs font-medium text-gray-400">{s.unit}</span>}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400">{s.label}</p>
          </div>
        ))}
      </div>

      {recentActivities.length > 0 && (
        <div className="px-5 pb-2 pt-3">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            Últimas atividades
          </h3>
          <div className="divide-y divide-gray-50">
            {recentActivities.slice(0, 5).map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900">{a.name}</p>
                  <p className="text-xs text-gray-400">
                    {formatDate(a.startDate)} · {a.distanceKm} km · {formatDuration(a.movingTimeMin)}
                  </p>
                </div>
                <div className="shrink-0 pl-3 text-right text-xs tabular-nums text-gray-400">
                  <p>{a.avgSpeedKmh} km/h</p>
                  <p>{a.elevationGain} m ↑</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
