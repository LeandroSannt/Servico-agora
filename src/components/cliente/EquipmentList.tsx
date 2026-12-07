'use client'

interface EquipmentItem {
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
}

interface Props {
  equipment: EquipmentItem[]
}

function formatCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatKm(km: number) {
  return km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

const MAINTENANCE_THRESHOLD = 2000

export default function EquipmentList({ equipment }: Props) {
  if (equipment.length === 0) {
    return (
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Equipamentos</h2>
        <p className="text-sm text-gray-500">Nenhum equipamento cadastrado.</p>
      </section>
    )
  }

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-gray-700">Equipamentos</h2>
      <div className="space-y-3">
        {equipment.map((eq) => {
          const kmRatio = eq.totalDistanceKm !== null
            ? Math.min(eq.totalDistanceKm / MAINTENANCE_THRESHOLD, 1)
            : null
          const needsMaintenance = eq.totalDistanceKm !== null && eq.totalDistanceKm > 2000 && !eq.retired

          return (
            <div key={eq.id} className="rounded-lg border border-gray-100 p-3">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-900">{eq.name}</span>
                    {eq.retired ? (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                        Aposentado
                      </span>
                    ) : (
                      <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
                        Ativo
                      </span>
                    )}
                  </div>
                  {(eq.brand || eq.model) && (
                    <p className="text-xs text-gray-500">
                      {[eq.brand, eq.model].filter(Boolean).join(' ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                {eq.totalDistanceKm !== null && (
                  <span>{formatKm(eq.totalDistanceKm)} km total</span>
                )}
                <span>{eq.serviceCount} serviços</span>
                <span>Investido: {formatCurrency(eq.totalSpentOnEquipment)}</span>
              </div>

              {kmRatio !== null && (
                <div className="mt-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                    <div
                      className={`h-full rounded-full transition-all ${
                        needsMaintenance ? 'bg-amber-500' : 'bg-green-500'
                      }`}
                      style={{ width: `${Math.round(kmRatio * 100)}%` }}
                    />
                  </div>
                  {needsMaintenance && (
                    <p className="mt-1 text-xs text-amber-600">
                      Revisão recomendada (mais de 2.000 km)
                    </p>
                  )}
                </div>
              )}

              {eq.totalDistanceKm === null && (
                <p className="mt-2 text-xs italic text-gray-400">Sem dados do Strava</p>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
