'use client'

import { useState } from 'react'
import { CheckCircle } from 'lucide-react'
import { Button, Checkbox, Input, Modal, Textarea } from '@/components/ui'
import type { OrderEquipmentKm } from '@/hooks/api'

const RECOMMENDATION_MAX_LENGTH = 500

interface Props {
  orderNumber: string
  equipments: OrderEquipmentKm[]
  // Pergunta se repassa as taxas do Asaas (só quando a matriz recebe online)
  askPaymentCosts?: boolean
  onConfirm: (
    equipmentKm: Record<string, number>,
    recommendations: Record<string, string>,
    passPaymentCosts?: boolean
  ) => void
  onCancel: () => void
  loading: boolean
}

/**
 * Confirmação ao finalizar a OS: o km de cada bike (vem preenchido do Strava) e, se o mecânico
 * quiser, uma recomendação por equipamento que vira alerta na área do cliente.
 */
export default function FinishOrderModal({
  orderNumber,
  equipments,
  askPaymentCosts = false,
  onConfirm,
  onCancel,
  loading,
}: Props) {
  const [passPaymentCosts, setPassPaymentCosts] = useState(true)
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      equipments.map((e) => [e.id, e.suggestedKm !== null ? String(Math.round(e.suggestedKm)) : ''])
    )
  )
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(equipments.map((e) => [e.id, e.recommendation]))
  )
  const asksKm = equipments.some((e) => e.askKm)

  const handleConfirm = () => {
    const equipmentKm: Record<string, number> = {}
    for (const e of equipments) {
      if (!e.askKm) continue
      const km = Number(values[e.id])
      if (values[e.id].trim() !== '' && Number.isFinite(km) && km >= 0) equipmentKm[e.id] = km
    }
    // Vai o texto de todos, inclusive vazio: apagar o campo remove a recomendação já gravada
    onConfirm(equipmentKm, notes, askPaymentCosts ? passPaymentCosts : undefined)
  }

  return (
    <Modal isOpen onClose={onCancel} title={`Finalizar OS #${orderNumber}`}>
      <div className="space-y-4">
        {equipments.length > 0 && (
          <p className="text-sm text-gray-600">
            {asksKm
              ? 'Confirme a quilometragem atual. Ela fica registrada na OS e zera os componentes trocados na área do cliente.'
              : 'Se notou algo que o cliente precisa resolver em breve, deixe uma recomendação.'}
          </p>
        )}

        {equipments.map((e) => (
          <div key={e.id} className="rounded-lg border border-gray-200 p-3 sm:p-4 space-y-3">
            <p className="text-sm font-semibold text-gray-900">{e.name}</p>
            {e.askKm && (
              <Input
                label="Km atual"
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Ex: 5540"
                value={values[e.id]}
                onChange={(ev) => setValues((v) => ({ ...v, [e.id]: ev.target.value }))}
                hint={
                  e.suggestedKm !== null
                    ? 'Preenchido pelo Strava do cliente (pode estar até 1 dia atrasado).'
                    : 'Sem Strava vinculado. Deixe vazio se não souber.'
                }
              />
            )}
            {e.renews.length > 0 && (
              <p className="text-xs text-gray-600">
                Zera: {e.renews.map((r) => `${r.icon} ${r.label}`).join(' · ')}
              </p>
            )}
            <div>
              <Textarea
                label="Recomendação para o cliente (opcional)"
                placeholder="Ex: pneu traseiro no fim, trocar nos próximos 500 km"
                maxLength={RECOMMENDATION_MAX_LENGTH}
                className="min-h-[64px]"
                value={notes[e.id]}
                onChange={(ev) => setNotes((n) => ({ ...n, [e.id]: ev.target.value }))}
              />
              <p className="mt-1 text-xs text-gray-500">Aparece como alerta na área do cliente.</p>
            </div>
          </div>
        ))}

        {askPaymentCosts && (
          <div className="rounded-lg border border-gray-200 p-3 sm:p-4">
            <Checkbox
              label="Repassar as taxas do Asaas ao cliente"
              checked={passPaymentCosts}
              onChange={(e) => setPassPaymentCosts(e.target.checked)}
            />
            <p className="mt-1 text-xs text-gray-500">
              Vale para o pagamento online (Pix ou cartão). Desmarcado, o cliente paga só o valor da OS e a loja
              absorve as taxas do Asaas.
            </p>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 sm:gap-3 border-t pt-4">
          <Button variant="outline" onClick={onCancel} disabled={loading} className="w-full sm:w-auto">
            Cancelar
          </Button>
          <Button onClick={handleConfirm} isLoading={loading} className="w-full sm:w-auto">
            <CheckCircle className="h-4 w-4 mr-2" />
            Finalizar OS
          </Button>
        </div>
      </div>
    </Modal>
  )
}
