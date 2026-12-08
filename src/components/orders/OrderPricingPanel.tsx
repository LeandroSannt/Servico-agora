'use client'

// Ajuste de cobrança no detalhe da OS: serviços não cobrados e desconto em %.
// Fica disponível até a OS ser paga (a edição completa da OS some ao finalizar).

import { useState } from 'react'
import { Percent } from 'lucide-react'
import { Button, Input } from '@/components/ui'
import { useUpdateOrderPricing } from '@/hooks/api'
import {
  applyDiscount,
  discountAmount,
  formatDiscountPercent,
  normalizeDiscount,
  storedOrderSubtotal,
} from '@/lib/orders/pricing'

interface PricingService {
  id: string
  serviceName: string
  price: number | string
  quantity: number
  notCharged?: boolean
  packageUsage?: unknown | null
}

interface OrderPricingPanelProps {
  order: {
    id: string
    isVipOrder?: boolean
    discountPercent?: number | string | null
    services: PricingService[]
    products?: { unitPrice: number | string; quantity: number }[]
  }
  /** Recebe a OS devolvida pela API, para o detalhe aberto refletir o novo total. */
  onSaved: (order: unknown) => void
}

const brl = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

export default function OrderPricingPanel({ order, onSaved }: OrderPricingPanelProps) {
  const mutation = useUpdateOrderPricing()
  // Itens cobertos por pacote já saem a R$ 0: não entram na lista
  const chargeable = order.services.filter((s) => !s.packageUsage)

  const [notCharged, setNotCharged] = useState<Set<string>>(
    () => new Set(chargeable.filter((s) => s.notCharged).map((s) => s.id))
  )
  const savedDiscount = normalizeDiscount(order.discountPercent)
  const [discountInput, setDiscountInput] = useState(savedDiscount ? String(savedDiscount) : '')
  const [error, setError] = useState<string | null>(null)

  const raw = discountInput.trim() === '' ? 0 : Number(discountInput.replace(',', '.'))
  const discountInvalid = !Number.isFinite(raw) || raw < 0 || raw > 100
  const discount = discountInvalid ? 0 : normalizeDiscount(raw)

  const subtotal = storedOrderSubtotal(
    order.services.map((s) => ({ ...s, notCharged: notCharged.has(s.id) })),
    order.products ?? []
  )
  const total = order.isVipOrder ? 0 : applyDiscount(subtotal, discount)

  const changed =
    discount !== savedDiscount ||
    chargeable.some((s) => notCharged.has(s.id) !== !!s.notCharged)

  const toggle = (id: string, checked: boolean) => {
    setNotCharged((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const save = async () => {
    if (discountInvalid) return
    setError(null)
    try {
      const updated = await mutation.mutateAsync({
        id: order.id,
        discountPercent: discount,
        notChargedServiceIds: Array.from(notCharged),
      })
      onSaved(updated)
    } catch (e) {
      const res = (e as { response?: { data?: { error?: string } } } | null)?.response
      setError(res?.data?.error || 'Erro ao salvar o desconto')
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <Percent className="h-4 w-4 text-gray-500" />
        <h3 className="text-sm font-semibold text-gray-900">Cobrança</h3>
      </div>

      {chargeable.length > 0 && (
        <div className="space-y-2">
          {chargeable.map((s) => {
            const amount = Number(s.price) * s.quantity
            const off = notCharged.has(s.id)
            return (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-gray-300 text-blue-600"
                  checked={off}
                  onChange={(e) => toggle(s.id, e.target.checked)}
                />
                <span className="min-w-0 flex-1 truncate text-gray-900">
                  Não cobrar <span className="font-medium">{s.serviceName}</span>
                  {s.quantity > 1 && <span className="text-gray-500"> ({s.quantity}x)</span>}
                </span>
                <span className={`whitespace-nowrap ${off ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                  {brl(amount)}
                </span>
              </label>
            )
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t pt-3 text-sm">
        <label htmlFor={`discount-${order.id}`} className="whitespace-nowrap text-gray-700">
          Desconto (%)
        </label>
        <Input
          id={`discount-${order.id}`}
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          max="100"
          placeholder="0"
          value={discountInput}
          onChange={(e) => setDiscountInput(e.target.value)}
          className="w-28 text-right"
          error={discountInvalid ? 'Entre 0 e 100' : undefined}
        />
      </div>

      <div className="space-y-1 text-sm text-gray-700">
        {discount > 0 && !order.isVipOrder && (
          <>
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{brl(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Desconto ({formatDiscountPercent(discount)})</span>
              <span>-{brl(discountAmount(subtotal, discount))}</span>
            </div>
          </>
        )}
        {order.isVipOrder && <p className="text-amber-700">Cliente VIP: o total da OS é R$ 0,00</p>}
        <div className="flex justify-between text-base font-semibold">
          <span className="text-gray-900">Total</span>
          <span className="text-green-600">{brl(total)}</span>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex justify-end">
        <Button
          size="sm"
          onClick={save}
          disabled={!changed || discountInvalid}
          isLoading={mutation.isPending}
          className="w-full sm:w-auto"
        >
          Salvar cobrança
        </Button>
      </div>
    </div>
  )
}
