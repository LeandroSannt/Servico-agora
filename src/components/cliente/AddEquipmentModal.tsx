'use client'

import { useState } from 'react'
import { useAddEquipment } from '@/hooks/api/use-client-dashboard'

interface Props {
  open: boolean
  /** Bikes do Strava do cliente que ainda não estão em nenhum equipamento */
  stravaBikes: { id: string; name: string; distanceKm: number }[]
  onClose: () => void
}

const inputClass =
  'mt-1.5 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20'

const formatKm = (km: number) => km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })

function errorMessage(error: unknown): string {
  const apiMessage = (error as { response?: { data?: { error?: string } } })?.response?.data?.error
  return apiMessage || 'Não foi possível salvar. Tente novamente.'
}

export default function AddEquipmentModal({ open, stravaBikes, onClose }: Props) {
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [stravaGearId, setStravaGearId] = useState('')
  const addEquipment = useAddEquipment()

  if (!open) return null

  function close() {
    setName('')
    setBrand('')
    setModel('')
    setStravaGearId('')
    addEquipment.reset()
    onClose()
  }

  function pickStravaBike(id: string) {
    setStravaGearId(id)
    // Escolheu a bike do Strava antes de dar nome: aproveita o nome que ela já tem lá
    const bike = stravaBikes.find((b) => b.id === id)
    if (bike && !name.trim()) setName(bike.name)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || addEquipment.isPending) return
    addEquipment.mutate(
      { name: name.trim(), brand: brand.trim(), model: model.trim(), stravaGearId: stravaGearId || null },
      { onSuccess: close }
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Novo equipamento"
    >
      <form
        onSubmit={submit}
        className="mx-4 w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#FC4C02] to-orange-400 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-white">Novo equipamento</h3>
          </div>
        </div>

        <div className="space-y-4 px-6 py-5">
          {stravaBikes.length > 0 && (
            <label className="block">
              <span className="text-xs font-medium text-gray-500">
                Bike do Strava <span className="font-normal text-gray-400">(opcional)</span>
              </span>
              <select value={stravaGearId} onChange={(e) => pickStravaBike(e.target.value)} className={inputClass}>
                <option value="">Não vincular</option>
                {stravaBikes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} · {formatKm(b.distanceKm)} km
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-400">Vinculando, o km do equipamento vem das suas pedaladas.</p>
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-gray-500">Nome</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Speed, MTB do fim de semana"
              maxLength={80}
              required
              autoFocus
              className={inputClass}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-gray-500">
                Marca <span className="font-normal text-gray-400">(opcional)</span>
              </span>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ex: Caloi"
                maxLength={60}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-gray-500">
                Modelo <span className="font-normal text-gray-400">(opcional)</span>
              </span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Ex: Strada"
                maxLength={60}
                className={inputClass}
              />
            </label>
          </div>

          {addEquipment.isError && (
            <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorMessage(addEquipment.error)}
            </p>
          )}
        </div>

        <div className="flex gap-3 border-t border-gray-100 px-6 py-4">
          <button
            type="button"
            onClick={close}
            disabled={addEquipment.isPending}
            className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={addEquipment.isPending || !name.trim()}
            className="flex-1 rounded-xl bg-gradient-to-r from-[#FC4C02] to-orange-400 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-200 hover:shadow-orange-300 disabled:opacity-50"
          >
            {addEquipment.isPending ? 'Salvando...' : 'Adicionar'}
          </button>
        </div>
      </form>
    </div>
  )
}
