'use client'

// Previsão de retirada no detalhe da OS: mostra a data e o alerta, permite definir/alterar
// (com motivo quando já havia previsão) e lista o histórico. Alterável até a OS ser paga.

import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Button, Input, Textarea } from '@/components/ui'
import { useOrderPickup, useUpdateOrderPickup } from '@/hooks/api'
import { useNow } from '@/hooks/use-now'
import { formatPickup, pickupState, toDateTimeInputValue } from '@/lib/orders/pickup'
import PickupBadge from './PickupBadge'

interface OrderPickupPanelProps {
  orderId: string
  status: string
  pickupAt?: string | null
  /** Recebe a nova previsão, para o detalhe aberto e o selo refletirem sem fechar o modal. */
  onChanged?: (pickupAt: string | null) => void
}

export default function OrderPickupPanel({ orderId, status, pickupAt, onChanged }: OrderPickupPanelProps) {
  const now = useNow()
  const { data } = useOrderPickup(orderId)
  const mutation = useUpdateOrderPickup(orderId)
  const current = data?.pickupAt ?? pickupAt ?? null
  const isPaid = status === 'PAID'

  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const needsReason = !!current
  const startEdit = () => {
    setValue(current ? toDateTimeInputValue(current) : '')
    setReason('')
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (!value) return setError('Informe a nova previsão de retirada')
    if (needsReason && !reason.trim()) return setError('Informe o motivo da alteração')
    setError(null)
    try {
      const res = await mutation.mutateAsync({
        pickupAt: new Date(value).toISOString(),
        reason: needsReason ? reason.trim() : undefined,
      })
      onChanged?.(res.pickupAt)
      setEditing(false)
    } catch (e) {
      const res = (e as { response?: { data?: { error?: string } } } | null)?.response
      setError(res?.data?.error || 'Erro ao salvar a previsão de retirada')
    }
  }

  const changes = data?.changes ?? []

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock className="h-4 w-4 text-gray-500" />
        <h3 className="text-sm font-semibold text-gray-900">Previsão de retirada</h3>
        <PickupBadge state={pickupState({ status, pickupAt: current }, now)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={current ? 'font-medium text-gray-900' : 'text-gray-500'}>
          {current ? formatPickup(current, true) : 'Sem previsão'}
        </span>
        {!isPaid && !editing && (
          <Button size="sm" variant="outline" onClick={startEdit} className="w-full sm:w-auto">
            {current ? 'Alterar previsão' : 'Definir previsão'}
          </Button>
        )}
      </div>

      {editing && (
        <div className="space-y-3 border-t pt-3">
          <Input
            type="datetime-local"
            label={current ? 'Nova previsão de retirada' : 'Previsão de retirada'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          {needsReason && (
            <Textarea
              label="Motivo da alteração"
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: peça chegou atrasada"
            />
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button size="sm" onClick={save} isLoading={mutation.isPending}>
              Salvar previsão
            </Button>
          </div>
        </div>
      )}

      {changes.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Histórico</p>
          <ul className="space-y-2">
            {changes.map((c) => (
              <li key={c.id} className="text-sm text-gray-700">
                <p>
                  {c.previousPickupAt ? (
                    <>
                      <span className="text-gray-500 line-through">{formatPickup(c.previousPickupAt)}</span>
                      {' → '}
                    </>
                  ) : (
                    'Definida para '
                  )}
                  <span className="font-medium text-gray-900">{formatPickup(c.newPickupAt)}</span>
                </p>
                {c.reason && <p className="text-gray-700">Motivo: {c.reason}</p>}
                <p className="text-xs text-gray-500">
                  por {c.changedBy?.name ?? 'usuário removido'} em {formatPickup(c.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
