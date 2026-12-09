'use client'

import FinancialSummary from './FinancialSummary'
import EquipmentList from './EquipmentList'
import ActivitySummary from './ActivitySummary'
import ServiceHistory from './ServiceHistory'
import MaintenanceAlerts from './MaintenanceAlerts'
import ShopRecommendations from './ShopRecommendations'
import ActiveOrders from './ActiveOrders'
import type { ProgressStep } from '@/lib/orders/progress'
import { useEffect, useState } from 'react'
import { useClientDashboard, useClientSessionCheck } from '@/hooks/api/use-client-dashboard'

const STRAVA_ICON_PATH =
  'M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169'

/** Resultado de conectar/desconectar o Strava pelo painel (vem em ?strava= na volta) */
const STRAVA_RESULTS: Record<string, { tone: 'success' | 'neutral' | 'error'; text: string }> = {
  connected: { tone: 'success', text: 'Strava conectado. Suas pedaladas já aparecem aqui.' },
  disconnected: { tone: 'neutral', text: 'Strava desconectado. Você pode conectar de novo quando quiser.' },
  in_use: {
    tone: 'error',
    text: 'Essa conta do Strava já está vinculada a outro cadastro. Entre no Strava com a sua conta ou fale com a loja.',
  },
  other_account: {
    tone: 'error',
    text: 'Seu cadastro já está vinculado a outra conta do Strava. Entre no Strava com aquela conta ou fale com a loja.',
  },
  denied: { tone: 'neutral', text: 'Você não autorizou o acesso ao Strava. Nada foi alterado.' },
  error: { tone: 'error', text: 'Não foi possível conectar ao Strava. Tente novamente.' },
  athlete_limit: {
    tone: 'error',
    text: 'O Strava está temporariamente indisponível para novas conexões. Tente de novo mais tarde ou fale com a loja.',
  },
}

const RESULT_TONES = {
  success: 'border-green-200 bg-green-50 text-green-800',
  neutral: 'border-gray-200 bg-white text-gray-700',
  error: 'border-red-200 bg-red-50 text-red-700',
}

export interface DashboardData {
  client: {
    name: string
    storeName: string
    companyName: string
    companyColor: string | null
    storePhone: string | null
    photoUrl: string | null
  }
  stravaConnected: boolean
  stravaExpired?: boolean
  financialSummary: {
    totalSpent: number
    ordersCount: number
    yearSpent: number
    yearOrdersCount: number
    activePackages: number
    remainingUses: number
    costPerKm: number | null
  }
  equipment: {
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
    customComponents: {
      key: string
      label: string
      icon: string
      thresholdKm: number
      currentKm: number
    }[]
  }[]
  stravaBikes: { id: string; name: string; distanceKm: number }[]
  maintenanceAlerts: {
    equipmentId: string
    equipmentName: string
    totalDistanceKm: number
    components: {
      key: string
      label: string
      icon: string
      kmSince: number
      thresholdKm: number
      status: 'overdue' | 'warning' | 'ok'
    }[]
  }[]
  activeOrders: {
    id: string
    orderNumber: string
    status: string
    pausedReason: string | null
    steps: ProgressStep[]
    services: string[]
    equipments: string[]
  }[]
  recommendations: {
    id: string
    equipmentName: string
    text: string
    orderNumber: string
    createdAt: string
  }[]
  activitySummary: {
    monthDistanceKm: number
    monthActivityCount: number
    monthCalories: number
  }
  recentActivities: {
    id: number
    name: string
    sportType: string
    startDate: string
    distanceKm: number
    movingTimeMin: number
    elevationGain: number
    avgSpeedKmh: number
    calories: number
    gearId: string | null
  }[]
  serviceHistory: {
    id: string
    orderNumber: string
    status: string
    createdAt: string
    totalAmount: number
    isVipOrder: boolean
    equipments: { name: string; km: number | null }[]
    services: { name: string; price: number; quantity: number; equipments: string[] }[]
    products: { name: string; quantity: number; unitPrice: number }[]
  }[]
}

interface Props {
  initialData: DashboardData
  stravaResult?: string
}

export default function DashboardView({ initialData, stravaResult }: Props) {
  const { data = initialData } = useClientDashboard(initialData)
  useClientSessionCheck()
  const [result, setResult] = useState(stravaResult ? STRAVA_RESULTS[stravaResult] : undefined)
  // Tira o ?strava= do endereço para o aviso não voltar ao recarregar a página
  useEffect(() => {
    if (stravaResult) window.history.replaceState(null, '', '/cliente')
  }, [stravaResult])
  // Nunca conectou o Strava (entrou com email e senha): oferece o vínculo
  const canLinkStrava = !data.stravaConnected && !data.stravaExpired
  const hasActiveOrders = data.activeOrders.length > 0
  const hasRecommendations = data.recommendations.length > 0
  const hasAlerts = data.maintenanceAlerts.length > 0
  const hasNotices = hasRecommendations || hasAlerts
  return (
    <main className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-orange-50/30">
      <div className="fixed left-0 right-0 top-0 z-10 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

      {/* Desktop: usa a largura da tela (até 3 colunas) em vez de uma coluna estreita no meio */}
      <div className="mx-auto max-w-7xl px-3 pb-8 pt-5 sm:px-6 sm:pt-6 2xl:max-w-[1480px]">
        {/* Header */}
        <header className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
          <div className="relative bg-gradient-to-br from-gray-900 to-gray-800 px-5 py-5 text-white sm:px-8 sm:py-6 lg:px-6 lg:py-4">
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.04]"
              style={{
                backgroundImage:
                  'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Ccircle cx=\'2\' cy=\'2\' r=\'1\' fill=\'%23fff\'/%3E%3C/svg%3E")',
              }}
            />
            <div className="relative flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {data.client.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- foto no CDN do Strava: não passa pelo otimizador do Next
                  <img
                    src={data.client.photoUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-white/20"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-base font-bold text-white ring-2 ring-white/10"
                  >
                    {data.client.name.trim().charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">
                    Olá, {data.client.name.split(' ')[0]}
                  </h1>
                  <p className="mt-0.5 truncate text-sm text-gray-300">{data.client.storeName}</p>
                </div>
              </div>
              {data.stravaConnected && (
                <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#FC4C02]/20 px-3 py-1.5 text-xs font-semibold text-orange-300">
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <path d={STRAVA_ICON_PATH} />
                  </svg>
                  Strava conectado
                </span>
              )}
            </div>
          </div>
        </header>

        {result && (
          <div
            role="status"
            className={`mt-4 flex items-start justify-between gap-3 rounded-2xl border p-4 text-sm ${RESULT_TONES[result.tone]}`}
          >
            <span>{result.text}</span>
            <button
              type="button"
              onClick={() => setResult(undefined)}
              className="shrink-0 font-medium underline opacity-70 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        )}

        {canLinkStrava && (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FC4C02] text-white">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d={STRAVA_ICON_PATH} />
                </svg>
              </span>
              <div>
                <p className="text-sm font-semibold text-gray-900">Conecte seu Strava</p>
                <p className="text-sm text-gray-600">
                  Veja suas pedaladas aqui e acompanhe o km das bikes para saber a hora da revisão.
                </p>
              </div>
            </div>
            <a
              href="/api/cliente/strava"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FC4C02] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#e04400]"
            >
              Conectar com Strava
            </a>
          </div>
        )}

        {data.stravaExpired && (
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <svg className="h-5 w-5 shrink-0 text-amber-500" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
            </svg>
            <span>
              Seu Strava está desconectado.{' '}
              <a href="/api/cliente/strava" className="font-semibold underline hover:text-amber-900">
                Reconectar
              </a>
            </span>
          </div>
        )}

        {/* O que pede atenção agora: OS na oficina ao lado dos recados e alertas (tela larga) */}
        {(hasActiveOrders || hasNotices) && (
          <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
            {hasActiveOrders && (
              <div className={hasNotices ? 'xl:col-span-8' : 'xl:col-span-12'}>
                <ActiveOrders orders={data.activeOrders} />
              </div>
            )}
            {hasNotices && (
              <div
                className={
                  hasActiveOrders
                    ? 'space-y-4 xl:col-span-4'
                    : `space-y-4 xl:col-span-12 ${hasRecommendations && hasAlerts ? 'xl:grid xl:grid-cols-2 xl:items-start xl:gap-4 xl:space-y-0' : ''}`
                }
              >
                <ShopRecommendations
                  recommendations={data.recommendations}
                  clientName={data.client.name}
                  storePhone={data.client.storePhone}
                />
                <MaintenanceAlerts
                  alerts={data.maintenanceAlerts}
                  clientName={data.client.name}
                  storePhone={data.client.storePhone}
                />
              </div>
            )}
          </div>
        )}

        {/* Celular: uma coluna. lg: duas (equipamentos + atividade | financeiro + histórico).
            xl: três (equipamentos | atividade | financeiro + histórico). */}
        <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div className={`lg:col-span-7 ${data.stravaConnected ? 'xl:col-span-5' : 'xl:col-span-8'}`}>
            <EquipmentList
              equipment={data.equipment}
              stravaBikes={data.stravaBikes}
              stravaConnected={data.stravaConnected}
            />
          </div>

          {data.stravaConnected && (
            <div className="lg:order-3 lg:col-span-7 xl:order-none xl:col-span-3">
              <ActivitySummary
                monthDistanceKm={data.activitySummary.monthDistanceKm}
                monthActivityCount={data.activitySummary.monthActivityCount}
                monthCalories={data.activitySummary.monthCalories}
                recentActivities={data.recentActivities}
                connected={data.stravaConnected}
              />
            </div>
          )}

          <div className="space-y-4 lg:order-2 lg:col-span-5 lg:row-span-2 xl:order-none xl:col-span-4 xl:row-span-1">
            <FinancialSummary {...data.financialSummary} />
            <ServiceHistory serviceHistory={data.serviceHistory} />
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 flex flex-col items-center gap-3 pb-4">
          <div className="flex items-center gap-4 text-xs">
            {data.stravaConnected && (
              <form action="/api/cliente/strava/disconnect" method="POST">
                <button
                  type="submit"
                  className="text-[#FC4C02] hover:text-[#e04400]"
                  onClick={(e) => {
                    if (!confirm('Deseja desconectar sua conta Strava?')) e.preventDefault()
                  }}
                >
                  Desconectar Strava
                </button>
              </form>
            )}
            <form action="/api/cliente/logout" method="POST">
              <button type="submit" className="text-gray-400 hover:text-gray-600">
                Sair
              </button>
            </form>
          </div>
          <span className="text-xs text-gray-300">Serviço Agora</span>
        </div>
      </div>
    </main>
  )
}
