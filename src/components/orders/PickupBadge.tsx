import { AlarmClock, AlertTriangle } from 'lucide-react'
import { Badge } from '@/components/ui'
import type { PickupState } from '@/lib/orders/pickup'

/** Selo do alerta de retirada: só aparece quando está próxima ou atrasada. */
export default function PickupBadge({ state, className = '' }: { state: PickupState; className?: string }) {
  if (state === 'soon') {
    return (
      <Badge variant="warning" className={`whitespace-nowrap ${className}`}>
        <AlarmClock className="h-3 w-3 mr-1" />
        Retirada próxima
      </Badge>
    )
  }
  if (state === 'overdue') {
    return (
      <Badge variant="danger" className={`whitespace-nowrap ${className}`}>
        <AlertTriangle className="h-3 w-3 mr-1" />
        Retirada atrasada
      </Badge>
    )
  }
  return null
}

/** Fundo da linha da listagem conforme o estado da retirada. */
export function pickupRowClass(state: PickupState): string {
  if (state === 'soon') return 'bg-amber-50 hover:bg-amber-100 focus-visible:bg-amber-100'
  if (state === 'overdue') return 'bg-red-50 hover:bg-red-100 focus-visible:bg-red-100'
  return 'hover:bg-blue-50/60 focus-visible:bg-blue-50'
}
