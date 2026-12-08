'use client'

import { Check, Plus, Wrench } from 'lucide-react'
import type { EquipmentMaintenance } from '@/hooks/api'

interface CatalogService {
  id: string
  name: string
  isActive: boolean
  renewsComponents?: string[]
}

interface Props {
  equipments: EquipmentMaintenance[]
  services: CatalogService[]
  /** Linhas de serviço atuais do formulário, para marcar o que já foi adicionado. */
  lines: { serviceId?: string | null; equipmentIds?: string[] }[]
  onAddService: (serviceId: string, equipmentId: string) => void
  /** A loja dá baixa na recomendação do mecânico (resolvida nesta visita ou antes) */
  onResolveRecommendation: (recommendationId: string) => void
  resolvingRecommendationId?: string
  disabled?: boolean
}

const formatKm = (km: number) => Math.round(km).toLocaleString('pt-BR')
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })

/**
 * Km e componentes vencidos das bikes do cliente (Strava) e recomendações em aberto do mecânico,
 * no balcão ao abrir a OS. Cada serviço do catálogo que renova um componente em alerta entra na
 * OS com um clique.
 */
export default function ClientMaintenancePanel({
  equipments,
  services,
  lines,
  onAddService,
  onResolveRecommendation,
  resolvingRecommendationId,
  disabled,
}: Props) {
  if (equipments.length === 0) return null

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 sm:p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Wrench className="h-4 w-4 text-orange-600" />
        <h3 className="text-sm font-medium text-gray-700">Manutenção dos equipamentos</h3>
      </div>

      <div className="space-y-3">
        {equipments.map((eq) => {
          const alertKeys = new Set(eq.alerts.map((a) => a.key))
          const suggestions = services.filter(
            (s) => s.isActive && (s.renewsComponents ?? []).some((key) => alertKeys.has(key))
          )
          return (
            <div key={eq.id} className="rounded-lg bg-gray-50 border border-gray-200 p-3 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-semibold text-gray-900">{eq.name}</p>
                {eq.totalKm !== null && (
                  <p className="text-sm text-gray-600 tabular-nums" title="Km do Strava do cliente">
                    {formatKm(eq.totalKm)} km
                  </p>
                )}
              </div>

              {eq.recommendations.map((r) => (
                <div
                  key={r.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="whitespace-pre-line break-words text-xs text-gray-900">{r.text}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      Recomendado na OS #{r.orderNumber} · {formatDate(r.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onResolveRecommendation(r.id)}
                    disabled={!!resolvingRecommendationId}
                    className="shrink-0 text-xs font-medium text-blue-700 underline hover:text-blue-900 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {resolvingRecommendationId === r.id ? 'Salvando…' : 'Dar baixa'}
                  </button>
                </div>
              ))}

              {eq.totalKm === null ? null : eq.alerts.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-green-700">
                  <Check className="h-3.5 w-3.5" />
                  Componentes em dia
                </p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {eq.alerts.map((a) => (
                    <li
                      key={a.key}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${
                        a.status === 'overdue'
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                      title={a.status === 'overdue' ? 'Passou do intervalo de troca' : 'Perto do intervalo de troca'}
                    >
                      <span aria-hidden>{a.icon}</span>
                      {a.label} {formatKm(a.kmSince)}/{formatKm(a.thresholdKm)} km
                    </li>
                  ))}
                </ul>
              )}

              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {suggestions.map((s) => {
                    const added = lines.some(
                      (l) => l.serviceId === s.id && (l.equipmentIds ?? []).includes(eq.id)
                    )
                    return added ? (
                      <span
                        key={s.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {s.name}
                      </span>
                    ) : (
                      <button
                        key={s.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => onAddService(s.id, eq.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {s.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
