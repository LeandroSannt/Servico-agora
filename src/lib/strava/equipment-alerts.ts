import { getComponentAlerts } from './maintenance-intervals'
import { kmSinceReplacement } from './order-replacements'

export interface ComponentAlert {
  key: string
  label: string
  icon: string
  kmSince: number
  thresholdKm: number
  status: 'overdue' | 'warning'
}

interface CustomComponentLimit {
  key: string
  label: string
  icon: string
  thresholdKm: number
}

/**
 * Componentes de uma bike em atenção (a partir de 80% do intervalo) ou vencidos,
 * padrão e personalizados. `replacements` é o km da última troca de cada componente.
 */
export function equipmentAlerts(
  totalKm: number,
  replacements: Record<string, number>,
  customComponents: CustomComponentLimit[]
): ComponentAlert[] {
  const standard = getComponentAlerts(totalKm, replacements)
    .filter((a) => a.isWarning)
    .map((a) => ({
      key: a.key,
      label: a.label,
      icon: a.icon,
      kmSince: a.kmSinceLastService,
      thresholdKm: a.thresholdKm,
      status: a.isOverdue ? ('overdue' as const) : ('warning' as const),
    }))

  const custom = customComponents.flatMap((cc) => {
    if (cc.thresholdKm <= 0) return []
    const km = kmSinceReplacement(totalKm, replacements[cc.key])
    if (km / cc.thresholdKm < 0.8) return []
    return [
      {
        key: cc.key,
        label: cc.label,
        icon: cc.icon,
        kmSince: Math.round(km),
        thresholdKm: cc.thresholdKm,
        status: km >= cc.thresholdKm ? ('overdue' as const) : ('warning' as const),
      },
    ]
  })

  return [...standard, ...custom]
}
