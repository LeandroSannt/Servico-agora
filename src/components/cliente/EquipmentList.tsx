'use client'

import { useEffect, useState } from 'react'
import { useResetComponent, useAddCustomComponent, useLinkStravaBike } from '@/hooks/api/use-client-dashboard'
import AddEquipmentModal from './AddEquipmentModal'
import { getComponentAlerts } from '@/lib/strava/maintenance-intervals'

interface CustomComponentItem {
  key: string
  label: string
  icon: string
  thresholdKm: number
  currentKm: number
}

interface EquipmentItem {
  id: string
  name: string
  brand: string | null
  model: string | null
  tags: string[]
  linkedToStrava: boolean
  totalDistanceKm: number | null
  retired: boolean
  serviceCount: number
  totalSpentOnEquipment: number
  lastServiceDate: string | null
  componentReplacements: Record<string, number>
  componentShopOrders: Record<string, string>
  customComponents: CustomComponentItem[]
}

interface StravaBike {
  id: string
  name: string
  distanceKm: number
}

interface Props {
  equipment: EquipmentItem[]
  /** Bikes do Strava do cliente ainda sem equipamento (vazio se o Strava não está conectado) */
  stravaBikes: StravaBike[]
  stravaConnected: boolean
}

/** Equipamento sem km (ex.: cadastrado pela loja): o cliente escolhe qual bike do Strava é ele. */
function LinkStravaBike({ equipmentId, stravaBikes }: { equipmentId: string; stravaBikes: StravaBike[] }) {
  const [gearId, setGearId] = useState('')
  const link = useLinkStravaBike()

  return (
    <div className="rounded-xl border border-orange-100 bg-orange-50/60 p-3">
      <p className="text-xs font-medium text-gray-700">Qual bike do seu Strava é esta?</p>
      <div className="mt-2 flex gap-2">
        <select
          value={gearId}
          onChange={(e) => setGearId(e.target.value)}
          aria-label="Bike do Strava"
          className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
        >
          <option value="">Escolha a bike</option>
          {stravaBikes.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {formatKm(b.distanceKm)} km
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!gearId || link.isPending}
          onClick={() => link.mutate({ equipmentId, stravaGearId: gearId })}
          className="shrink-0 rounded-lg bg-[#FC4C02] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e04400] disabled:opacity-50"
        >
          {link.isPending ? 'Salvando...' : 'Vincular'}
        </button>
      </div>
      {link.isError && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          Não foi possível vincular. Tente novamente.
        </p>
      )}
    </div>
  )
}

function formatCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatKm(km: number) {
  return km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

function ComponentGauge({ label, icon, progress, kmDone, thresholdKm, status, shopOrder, onReset, resetting }: {
  label: string
  icon: string
  progress: number
  kmDone: number
  thresholdKm: number
  status: 'ok' | 'warning' | 'overdue'
  /** Número da OS quando a última troca foi feita na loja */
  shopOrder?: string
  onReset: () => void
  resetting: boolean
}) {
  const colorMap = {
    ok: 'from-green-400 to-green-500',
    warning: 'from-amber-400 to-amber-500',
    overdue: 'from-red-400 to-red-500',
  }
  const textColor = {
    ok: 'text-green-600',
    warning: 'text-amber-600',
    overdue: 'text-red-600',
  }

  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium leading-tight text-gray-700">
          <span className="text-sm">{icon}</span>
          {/* Nome longo quebra em duas linhas; o km à direita nunca quebra */}
          <span className="min-w-0 break-words">{label}</span>
        </span>
        <span className={`shrink-0 whitespace-nowrap text-xs font-bold tabular-nums ${textColor[status]}`}>
          {formatKm(kmDone)} / {formatKm(thresholdKm)} km
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${colorMap[status]} transition-all`}
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between">
        {status === 'overdue' ? (
          <p className="text-[10px] font-semibold uppercase tracking-wider text-red-500">
            Troca recomendada
          </p>
        ) : shopOrder ? (
          <p className="text-[10px] font-medium text-gray-500">Feito na loja · OS #{shopOrder}</p>
        ) : <span />}
        <button
          type="button"
          onClick={onReset}
          disabled={resetting}
          className="text-[10px] font-medium text-[#FC4C02] hover:text-[#e04400] disabled:opacity-50"
        >
          {resetting ? 'Salvando...' : 'Troquei'}
        </button>
      </div>
    </div>
  )
}

function ConfirmModal({ open, label, currentKm, onConfirm, onCancel, loading }: {
  open: boolean
  label: string
  currentKm: number
  onConfirm: (km: number) => void
  onCancel: () => void
  loading: boolean
}) {
  const [kmValue, setKmValue] = useState('')
  const [lastLabel, setLastLabel] = useState('')

  if (open && label !== lastLabel) {
    setKmValue('')
    setLastLabel(label)
  }

  if (!open) return null

  const alreadyRidden = kmValue === '' ? 0 : Number(kmValue)
  const replacedAtKm = currentKm - alreadyRidden

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="mx-4 w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#FC4C02] to-orange-400 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-white">Confirmar troca</h3>
          </div>
        </div>
        <div className="px-6 py-5">
          <p className="text-sm text-gray-600">
            Marcar <span className="font-semibold text-gray-900">{label}</span> como trocado?
          </p>
          <p className="mt-1 text-xs text-gray-400">O contador será zerado.</p>

          <label className="mt-4 block">
            <span className="text-xs font-medium text-gray-500">Km já rodado no novo componente <span className="font-normal text-gray-400">(opcional)</span></span>
            <div className="relative mt-1.5">
              <input
                type="number"
                value={kmValue}
                onChange={(e) => setKmValue(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-4 pr-12 text-sm font-medium text-gray-900 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-gray-400">km</span>
            </div>
            <p className="mt-1.5 text-xs text-gray-400">
              {kmValue === ''
                ? 'Deixe vazio se o componente é novo (0 km)'
                : `Componente já instalado com ${formatKm(alreadyRidden)} km de uso`}
            </p>
          </label>
        </div>
        <div className="flex gap-3 border-t border-gray-100 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(Math.max(0, replacedAtKm))}
            disabled={loading}
            className="flex-1 rounded-xl bg-gradient-to-r from-[#FC4C02] to-orange-400 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-200 hover:shadow-orange-300 disabled:opacity-50"
          >
            {loading ? 'Salvando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  )
}

const ICON_OPTIONS = ['🔩', '⛓️', '🛞', '🛑', '⚙️', '🔗', '🎗️', '🔧', '💡', '🔋', '🪛', '🧲']

function AddComponentModal({ open, onAdd, onCancel, loading }: {
  open: boolean
  onAdd: (data: { label: string; thresholdKm: number; currentKm: number; icon: string }) => void
  onCancel: () => void
  loading: boolean
}) {
  const [label, setLabel] = useState('')
  const [thresholdKm, setThresholdKm] = useState('')
  const [currentKm, setCurrentKm] = useState('')
  const [icon, setIcon] = useState('🔩')

  if (!open) return null

  const canSubmit = label.trim() !== ''

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="mx-4 w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#FC4C02] to-orange-400 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <svg className="h-5 w-5 text-white" viewBox="0 0 20 20" fill="currentColor">
                <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-white">Novo componente</h3>
          </div>
        </div>
        <div className="space-y-4 px-6 py-5">
          <label className="block">
            <span className="text-xs font-medium text-gray-500">Nome do componente</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex: Pneu Pirelli Cinturato"
              className="mt-1.5 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-900 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-500">Km máxima para troca <span className="font-normal text-gray-400">(opcional)</span></span>
            <div className="relative mt-1.5">
              <input
                type="number"
                value={thresholdKm}
                onChange={(e) => setThresholdKm(e.target.value)}
                placeholder="3000"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-4 pr-12 text-sm text-gray-900 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-gray-400">km</span>
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-500">Km já rodado (opcional)</span>
            <div className="relative mt-1.5">
              <input
                type="number"
                value={currentKm}
                onChange={(e) => setCurrentKm(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-4 pr-12 text-sm text-gray-900 focus:border-[#FC4C02] focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-gray-400">km</span>
            </div>
            <p className="mt-1 text-xs text-gray-400">Deixe vazio se o componente é novo</p>
          </label>

          <div>
            <span className="text-xs font-medium text-gray-500">Ícone</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ICON_OPTIONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setIcon(ic)}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg transition-all ${
                    icon === ic
                      ? 'bg-[#FC4C02]/10 ring-2 ring-[#FC4C02]'
                      : 'bg-gray-50 hover:bg-gray-100'
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex gap-3 border-t border-gray-100 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onAdd({ label: label.trim(), thresholdKm: Number(thresholdKm), currentKm: Number(currentKm) || 0, icon })}
            disabled={loading || !canSubmit}
            className="flex-1 rounded-xl bg-gradient-to-r from-[#FC4C02] to-orange-400 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-200 hover:shadow-orange-300 disabled:opacity-50"
          >
            {loading ? 'Salvando...' : 'Adicionar'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function EquipmentList({ equipment, stravaBikes, stravaConnected }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [addingEquipment, setAddingEquipment] = useState(false)
  const [confirmData, setConfirmData] = useState<{ equipmentId: string; componentKey: string; label: string; currentKm: number } | null>(null)
  const [addingComponentFor, setAddingComponentFor] = useState<string | null>(null)

  const resetMutation = useResetComponent()
  const addComponentMutation = useAddCustomComponent()

  // Desktop tem espaço: a primeira bike ativa já abre com os componentes à mostra.
  // No efeito (e não no estado inicial) para o HTML do servidor bater com o do navegador.
  const firstActiveId = equipment.find((e) => !e.retired)?.id ?? null
  useEffect(() => {
    if (firstActiveId && window.matchMedia('(min-width: 1024px)').matches) {
      setExpandedId((current) => current ?? firstActiveId)
    }
  }, [firstActiveId])

  function handleAddComponent(data: { label: string; thresholdKm: number; currentKm: number; icon: string }) {
    if (!addingComponentFor) return
    addComponentMutation.mutate(
      { equipmentId: addingComponentFor, ...data },
      { onSettled: () => setAddingComponentFor(null) },
    )
  }

  function handleReset(km: number) {
    if (!confirmData) return
    resetMutation.mutate(
      { equipmentId: confirmData.equipmentId, componentKey: confirmData.componentKey, currentKm: km },
      { onSettled: () => setConfirmData(null) },
    )
  }

  if (equipment.length === 0) {
    return (
      <section className="rounded-2xl bg-white p-5 shadow-lg shadow-gray-200/60">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M6 3.75A2.75 2.75 0 018.75 1h2.5A2.75 2.75 0 0114 3.75v.443c.572.055 1.14.122 1.706.2C17.053 4.582 18 5.75 18 7.07v3.469c0 1.126-.694 2.191-1.83 2.54-1.952.599-4.024.921-6.17.921s-4.219-.322-6.17-.921C2.694 12.73 2 11.665 2 10.539V7.07c0-1.321.947-2.489 2.294-2.676A41.047 41.047 0 016 4.193V3.75zm6.5 0v.325a41.622 41.622 0 00-5 0V3.75c0-.69.56-1.25 1.25-1.25h2.5c.69 0 1.25.56 1.25 1.25zM10 10a1 1 0 00-1 1v.01a1 1 0 001 1h.01a1 1 0 001-1V11a1 1 0 00-1-1H10z" clipRule="evenodd" />
            <path d="M3 15.055v-.684c.126.053.255.1.39.142 2.092.642 4.313.987 6.61.987 2.297 0 4.518-.345 6.61-.987.135-.043.264-.09.39-.142v.684c0 1.347-.985 2.53-2.363 2.686A41.454 41.454 0 0110 18c-1.572 0-3.118-.12-4.637-.358C3.985 17.585 3 16.402 3 15.055z" />
          </svg>
          Equipamentos
        </h2>
        <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center">
          <p className="text-sm text-gray-500">Nenhum equipamento cadastrado.</p>
          <p className="mt-1 text-xs text-gray-400">Cadastre sua bike aqui ou peça à loja no próximo atendimento.</p>
          <button
            type="button"
            onClick={() => setAddingEquipment(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            Adicionar equipamento
          </button>
        </div>
        <AddEquipmentModal open={addingEquipment} stravaBikes={stravaBikes} onClose={() => setAddingEquipment(false)} />
      </section>
    )
  }

  return (
    <section className="rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M6 3.75A2.75 2.75 0 018.75 1h2.5A2.75 2.75 0 0114 3.75v.443c.572.055 1.14.122 1.706.2C17.053 4.582 18 5.75 18 7.07v3.469c0 1.126-.694 2.191-1.83 2.54-1.952.599-4.024.921-6.17.921s-4.219-.322-6.17-.921C2.694 12.73 2 11.665 2 10.539V7.07c0-1.321.947-2.489 2.294-2.676A41.047 41.047 0 016 4.193V3.75zm6.5 0v.325a41.622 41.622 0 00-5 0V3.75c0-.69.56-1.25 1.25-1.25h2.5c.69 0 1.25.56 1.25 1.25zM10 10a1 1 0 00-1 1v.01a1 1 0 001 1h.01a1 1 0 001-1V11a1 1 0 00-1-1H10z" clipRule="evenodd" />
            <path d="M3 15.055v-.684c.126.053.255.1.39.142 2.092.642 4.313.987 6.61.987 2.297 0 4.518-.345 6.61-.987.135-.043.264-.09.39-.142v.684c0 1.347-.985 2.53-2.363 2.686A41.454 41.454 0 0110 18c-1.572 0-3.118-.12-4.637-.358C3.985 17.585 3 16.402 3 15.055z" />
          </svg>
          Equipamentos
        </h2>
        <span className="ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
          {equipment.filter((e) => !e.retired).length} ativo{equipment.filter((e) => !e.retired).length !== 1 ? 's' : ''}
        </span>
        <button
          type="button"
          onClick={() => setAddingEquipment(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 transition-colors hover:border-[#FC4C02]/40 hover:text-[#FC4C02]"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
          </svg>
          Adicionar
        </button>
      </div>
      <div className="divide-y divide-gray-50 px-5">
        {equipment.map((eq) => {
          const hasKm = eq.totalDistanceKm !== null
          const isExpanded = expandedId === eq.id
          const alerts = hasKm && !eq.retired ? getComponentAlerts(eq.totalDistanceKm!, eq.componentReplacements) : null
          const overdueCount = alerts?.filter((a) => a.isOverdue).length ?? 0
          const warningCount = alerts?.filter((a) => a.isWarning && !a.isOverdue).length ?? 0

          return (
            <div key={eq.id} className="py-4">
              <button
                type="button"
                className="flex w-full items-start justify-between text-left"
                onClick={() => setExpandedId(isExpanded ? null : eq.id)}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">{eq.name}</span>
                    {eq.retired ? (
                      <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-gray-500">
                        Aposentado
                      </span>
                    ) : overdueCount > 0 ? (
                      <span className="rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-600">
                        {overdueCount} alerta{overdueCount > 1 ? 's' : ''}
                      </span>
                    ) : warningCount > 0 ? (
                      <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-600">
                        Atenção
                      </span>
                    ) : !hasKm ? (
                      <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-gray-500">
                        Sem km
                      </span>
                    ) : (
                      <span className="rounded-md bg-green-50 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-green-600">
                        OK
                      </span>
                    )}
                  </div>
                  {(eq.brand || eq.model) && (
                    <p className="mt-0.5 text-xs text-gray-400">
                      {[eq.brand, eq.model].filter(Boolean).join(' ')}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {hasKm && (
                    <div className="text-right">
                      <p className={`text-lg font-bold tabular-nums ${overdueCount > 0 ? 'text-red-600' : 'text-gray-900'}`}>
                        {formatKm(eq.totalDistanceKm!)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-gray-400">km</p>
                    </div>
                  )}
                  <svg
                    className={`h-4 w-4 text-gray-300 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                  </svg>
                </div>
              </button>

              {isExpanded && (
                <div className="mt-3 space-y-3">
                  {/* Stats row */}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
                    <span>{eq.serviceCount} {eq.serviceCount === 1 ? 'serviço' : 'serviços'}</span>
                    <span>Investido: {formatCurrency(eq.totalSpentOnEquipment)}</span>
                    {hasKm && eq.totalDistanceKm! > 0 && eq.totalSpentOnEquipment > 0 && (
                      <span>{formatCurrency(eq.totalSpentOnEquipment / eq.totalDistanceKm!)}/km</span>
                    )}
                    {eq.lastServiceDate && (
                      <span>
                        Último: {new Date(eq.lastServiceDate).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
                      </span>
                    )}
                  </div>

                  {/* Component maintenance gauges */}
                  {alerts && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {alerts.map((a) => (
                        <ComponentGauge
                          key={a.key}
                          label={a.label}
                          icon={a.icon}
                          progress={a.progress}
                          kmDone={a.kmSinceLastService}
                          thresholdKm={a.thresholdKm}
                          status={a.status}
                          shopOrder={eq.componentShopOrders[a.key]}
                          onReset={() => setConfirmData({ equipmentId: eq.id, componentKey: a.key, label: a.label, currentKm: eq.totalDistanceKm! })}
                          resetting={resetMutation.isPending && resetMutation.variables?.componentKey === a.key && resetMutation.variables?.equipmentId === eq.id}
                        />
                      ))}
                      {eq.customComponents.map((cc) => {
                        const hasThreshold = cc.thresholdKm > 0
                        const progress = hasThreshold ? Math.min(cc.currentKm / cc.thresholdKm, 1) : 0
                        const isOverdue = hasThreshold && progress >= 1
                        const isWarning = hasThreshold && progress >= 0.8
                        const status = isOverdue ? 'overdue' as const : isWarning ? 'warning' as const : 'ok' as const
                        const isResetting = resetMutation.isPending && resetMutation.variables?.componentKey === cc.key && resetMutation.variables?.equipmentId === eq.id
                        return hasThreshold ? (
                          <ComponentGauge
                            key={cc.key}
                            label={cc.label}
                            icon={cc.icon}
                            progress={progress}
                            kmDone={Math.round(cc.currentKm)}
                            thresholdKm={cc.thresholdKm}
                            status={status}
                            onReset={() => setConfirmData({ equipmentId: eq.id, componentKey: cc.key, label: cc.label, currentKm: eq.totalDistanceKm! })}
                            resetting={isResetting}
                          />
                        ) : (
                          <div key={cc.key} className="rounded-xl border border-gray-100 bg-gray-50/50 p-3">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center gap-1.5 text-xs font-medium text-gray-700">
                                <span className="text-sm">{cc.icon}</span>
                                {cc.label}
                              </span>
                              <span className="text-xs font-bold tabular-nums text-gray-500">
                                {formatKm(Math.round(cc.currentKm))} km
                              </span>
                            </div>
                            <div className="mt-2 flex items-center justify-end">
                              <button
                                type="button"
                                onClick={() => setConfirmData({ equipmentId: eq.id, componentKey: cc.key, label: cc.label, currentKm: eq.totalDistanceKm! })}
                                disabled={isResetting}
                                className="text-[10px] font-medium text-[#FC4C02] hover:text-[#e04400] disabled:opacity-50"
                              >
                                {isResetting ? 'Salvando...' : 'Troquei'}
                              </button>
                            </div>
                          </div>
                        )
                      })}
                      <button
                        type="button"
                        onClick={() => setAddingComponentFor(eq.id)}
                        className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 p-3 text-xs font-medium text-gray-400 transition-colors hover:border-[#FC4C02]/40 hover:text-[#FC4C02]"
                      >
                        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
                        </svg>
                        Adicionar componente
                      </button>
                    </div>
                  )}

                  {!hasKm &&
                    (!eq.linkedToStrava && stravaBikes.length > 0 ? (
                      <LinkStravaBike equipmentId={eq.id} stravaBikes={stravaBikes} />
                    ) : (
                      <p className="text-xs italic text-gray-400">
                        {!stravaConnected
                          ? 'Conecte o Strava para acompanhar a quilometragem.'
                          : eq.linkedToStrava
                            ? 'Esta bike não apareceu no seu Strava na última leitura.'
                            : 'Não há bike livre no seu Strava para vincular a este equipamento.'}
                      </p>
                    ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <ConfirmModal
        open={!!confirmData}
        label={confirmData?.label ?? ''}
        currentKm={confirmData?.currentKm ?? 0}
        onConfirm={handleReset}
        onCancel={() => setConfirmData(null)}
        loading={resetMutation.isPending}
      />
      <AddEquipmentModal open={addingEquipment} stravaBikes={stravaBikes} onClose={() => setAddingEquipment(false)} />
      <AddComponentModal
        open={!!addingComponentFor}
        onAdd={handleAddComponent}
        onCancel={() => setAddingComponentFor(null)}
        loading={addComponentMutation.isPending}
      />
    </section>
  )
}
