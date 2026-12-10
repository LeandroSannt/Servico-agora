'use client'

import { useState } from 'react'
import { Package, Plus, Trash2 } from 'lucide-react'
import { Button, Select } from '@/components/ui'
import { usePackages, type ServicePackage } from '@/hooks/api'
import { formatCurrency } from '@/lib/utils'

export interface OrderPackageSale {
  /** id do pacote do cliente (venda já gravada) ou chave local (venda nova) */
  key: string
  name: string
  price: number
  quantity: number
  serviceName: string
  isNew: boolean
}

interface Props {
  storeId: string
  sales: OrderPackageSale[]
  canSell: boolean
  showValues: boolean
  onAdd: (pkg: ServicePackage, useNow: boolean) => void
  onRemove: (key: string) => void
}

/** Pacotes vendidos na OS: cada um é uma linha cobrada e já fica ativo para o cliente. */
export default function OrderPackageSalesSection({ storeId, sales, canSell, showValues, onAdd, onRemove }: Props) {
  const [packageId, setPackageId] = useState('')
  const [useNow, setUseNow] = useState(true)
  const { data, isLoading } = usePackages({ forStoreId: storeId, sellable: true, enabled: canSell && !!storeId })
  const packages = data?.data ?? []
  const selected = packages.find((p) => p.id === packageId)

  if (!canSell && sales.length === 0) return null

  const add = () => {
    if (!selected) return
    onAdd(selected, useNow)
    setPackageId('')
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-gray-900 flex items-center gap-2">
        <Package className="w-4 h-4 text-blue-600" />
        Pacotes vendidos nesta OS
      </h3>

      {sales.length > 0 && (
        <ul className="divide-y border rounded-lg bg-white">
          {sales.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{s.name}</p>
                <p className="text-xs text-gray-500">
                  {s.quantity}× {s.serviceName}
                  {s.isNew ? ' · ativado ao salvar a OS' : ' · ativo para o cliente'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {showValues && <span className="text-sm text-gray-900">{formatCurrency(s.price)}</span>}
                {canSell && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title={s.isNew ? 'Tirar da OS' : 'Desfazer venda'}
                    aria-label={`Remover pacote ${s.name}`}
                    onClick={() => {
                      if (!s.isNew && !window.confirm(`Desfazer a venda do pacote "${s.name}"? Ao salvar a OS o pacote é cancelado.`)) return
                      onRemove(s.key)
                    }}
                  >
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canSell && storeId && (
        packages.length === 0 && !isLoading ? (
          <p className="text-sm text-gray-500">Nenhum pacote disponível para venda nesta loja.</p>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1">
              <Select
                id="order-package-sale"
                label="Vender pacote"
                placeholder={isLoading ? 'Carregando…' : 'Selecione o pacote'}
                options={packages.map((p) => ({
                  value: p.id,
                  label: showValues ? `${p.name} — ${formatCurrency(p.price)}` : p.name,
                }))}
                value={packageId}
                onChange={(e) => setPackageId(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer sm:pb-2">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300"
                checked={useNow}
                onChange={(e) => setUseNow(e.target.checked)}
              />
              Já usar 1 nesta OS
            </label>
            <Button type="button" variant="outline" onClick={add} disabled={!selected}>
              <Plus className="w-4 h-4 mr-1" />
              Adicionar
            </Button>
          </div>
        )
      )}
    </div>
  )
}
