'use client'

import { MessageCircle } from 'lucide-react'
import { bookAlertMessage, whatsappTextLink } from '@/lib/strava/maintenance-messages'

interface ComponentAlert {
  key: string
  label: string
  icon: string
  kmSince: number
  thresholdKm: number
  status: 'overdue' | 'warning' | 'ok'
}

interface Alert {
  equipmentId: string
  equipmentName: string
  totalDistanceKm: number
  components: ComponentAlert[]
}

interface Props {
  alerts: Alert[]
  clientName: string
  /** Telefone da loja para o "Agendar na loja"; sem ele o botão não aparece */
  storePhone: string | null
}

function formatKm(km: number) {
  return km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

export default function MaintenanceAlerts({ alerts, clientName, storePhone }: Props) {
  if (alerts.length === 0) return null

  const totalOverdue = alerts.reduce(
    (sum, a) => sum + a.components.filter((c) => c.status === 'overdue').length,
    0,
  )
  const totalWarning = alerts.reduce(
    (sum, a) => sum + a.components.filter((c) => c.status === 'warning').length,
    0,
  )

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="flex items-center gap-3 bg-gradient-to-r from-red-500 to-orange-500 px-5 py-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm">
          <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
          </svg>
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-bold text-white">Manutenção necessária</h2>
          <p className="text-xs text-white/80">
            {totalOverdue > 0 && (
              <span>{totalOverdue} componente{totalOverdue > 1 ? 's' : ''} vencido{totalOverdue > 1 ? 's' : ''}</span>
            )}
            {totalOverdue > 0 && totalWarning > 0 && <span> · </span>}
            {totalWarning > 0 && (
              <span>{totalWarning} em atenção</span>
            )}
          </p>
        </div>
      </div>

      <div className="divide-y divide-gray-100">
        {alerts.map((alert) => {
          const bookLink = whatsappTextLink(
            storePhone,
            bookAlertMessage(
              clientName,
              alert.equipmentName,
              alert.totalDistanceKm,
              alert.components.map((c) => c.label)
            )
          )
          return (
          <div key={alert.equipmentId} className="px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-900">{alert.equipmentName}</h3>
              <span className="text-xs tabular-nums text-gray-400">
                {formatKm(alert.totalDistanceKm)} km total
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {alert.components.map((comp) => {
                const isOverdue = comp.status === 'overdue'
                const overKm = comp.kmSince - comp.thresholdKm
                return (
                  <div
                    key={comp.key}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                      isOverdue
                        ? 'bg-red-50 text-red-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    <span className="text-sm">{comp.icon}</span>
                    <div>
                      <span className="font-semibold">{comp.label}</span>
                      <span className="ml-1.5 tabular-nums opacity-75">
                        {isOverdue
                          ? `+${formatKm(overKm)} km`
                          : `${formatKm(comp.kmSince)} / ${formatKm(comp.thresholdKm)} km`}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
            {bookLink && (
              <a
                href={bookLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-green-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Agendar na loja
              </a>
            )}
          </div>
          )
        })}
      </div>
    </section>
  )
}
