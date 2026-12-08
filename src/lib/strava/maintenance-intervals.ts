export interface MaintenanceItem {
  key: string
  label: string
  thresholdKm: number
  icon: string
}

export const MAINTENANCE_INTERVALS: MaintenanceItem[] = [
  { key: 'chain', label: 'Corrente', thresholdKm: 3000, icon: '⛓️' },
  { key: 'tires', label: 'Pneus', thresholdKm: 6000, icon: '🛞' },
  { key: 'brake_pads', label: 'Pastilhas de freio', thresholdKm: 2000, icon: '🛑' },
  { key: 'cassette', label: 'Cassete', thresholdKm: 10000, icon: '⚙️' },
  { key: 'cables', label: 'Cabos e conduítes', thresholdKm: 5000, icon: '🔗' },
  { key: 'bar_tape', label: 'Fita de guidão', thresholdKm: 5000, icon: '🎗️' },
  { key: 'general_service', label: 'Revisão geral', thresholdKm: 2000, icon: '🔧' },
]

export function getComponentAlerts(
  totalDistanceKm: number,
  replacements?: Record<string, number>,
) {
  return MAINTENANCE_INTERVALS.map((item) => {
    const lastReplacedAtKm = replacements?.[item.key] ?? 0
    const kmSinceLastService = totalDistanceKm - lastReplacedAtKm
    const progress = kmSinceLastService / item.thresholdKm
    const isOverdue = progress >= 1
    const isWarning = progress >= 0.8

    return {
      ...item,
      kmSinceLastService: Math.round(Math.max(0, kmSinceLastService)),
      progress: Math.min(Math.max(0, progress), 1),
      isOverdue,
      isWarning,
      status: isOverdue ? 'overdue' as const : isWarning ? 'warning' as const : 'ok' as const,
    }
  })
}
