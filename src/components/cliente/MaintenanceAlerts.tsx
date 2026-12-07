'use client'

interface Alert {
  equipmentId: string
  equipmentName: string
  totalDistanceKm: number
  thresholdKm: number
}

interface Props {
  alerts: Alert[]
}

export default function MaintenanceAlerts({ alerts }: Props) {
  if (alerts.length === 0) return null

  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-800">
        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
        </svg>
        Alertas de manutenção
      </h2>
      <div className="space-y-2">
        {alerts.map((alert) => (
          <div key={alert.equipmentId} className="text-sm text-amber-900">
            <strong>{alert.equipmentName}</strong> está com{' '}
            {Math.round(alert.totalDistanceKm).toLocaleString('pt-BR')} km.
            Recomendamos uma revisão a cada {alert.thresholdKm.toLocaleString('pt-BR')} km.
          </div>
        ))}
      </div>
    </section>
  )
}
