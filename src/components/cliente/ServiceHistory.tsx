'use client'

interface ServiceOrder {
  id: string
  orderNumber: string
  status: string
  createdAt: string
  totalAmount: number
  isVipOrder: boolean
  equipments: { name: string; km: number | null }[]
  services: {
    name: string
    price: number
    quantity: number
    equipments: string[]
  }[]
  products: {
    name: string
    quantity: number
    unitPrice: number
  }[]
}

interface Props {
  serviceHistory: ServiceOrder[]
}

function formatCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatKm(km: number) {
  return km.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

const statusConfig: Record<string, { label: string; color: string }> = {
  RECEIVED: { label: 'Recebida', color: 'bg-gray-100 text-gray-600' },
  IN_PROGRESS: { label: 'Em andamento', color: 'bg-amber-50 text-amber-700' },
  PAUSED: { label: 'Pausada', color: 'bg-orange-50 text-orange-700' },
  FINISHED: { label: 'Finalizada', color: 'bg-blue-50 text-blue-700' },
  PAID: { label: 'Paga', color: 'bg-green-50 text-green-700' },
}

export default function ServiceHistory({ serviceHistory }: Props) {
  if (serviceHistory.length === 0) {
    return (
      <section className="rounded-2xl bg-white p-5 shadow-lg shadow-gray-200/60">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z" clipRule="evenodd" />
          </svg>
          Histórico de serviços
        </h2>
        <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center">
          <p className="text-sm text-gray-400">Nenhum serviço realizado ainda.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z" clipRule="evenodd" />
          </svg>
          Histórico de serviços
          <span className="ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
            {serviceHistory.length}
          </span>
        </h2>
      </div>
      <div className="divide-y divide-gray-50 px-5">
        {serviceHistory.map((order) => {
          const cfg = statusConfig[order.status] ?? { label: order.status, color: 'bg-gray-100 text-gray-600' }
          return (
            // <a> comum de propósito: o link gera o acesso público da OS ao abrir, e o prefetch
            // do next/link faria isso para o histórico inteiro
            <a
              key={order.orderNumber}
              href={`/cliente/os/${order.id}`}
              className="-mx-5 block px-5 py-3.5 transition-colors hover:bg-gray-50"
              title={`Ver detalhes da OS #${order.orderNumber}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">
                    {order.services.map((s) => s.name).join(', ') || 'Serviço'}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-400">
                    {order.equipments
                      .map((e) => (e.km !== null ? `${e.name} · ${formatKm(e.km)} km` : e.name))
                      .join(', ') || 'Sem equipamento'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-gray-900">
                    {order.isVipOrder ? 'VIP' : formatCurrency(order.totalAmount)}
                  </p>
                  <p className="text-xs text-gray-400">{formatDate(order.createdAt)}</p>
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${cfg.color}`}>
                  {cfg.label}
                </span>
                <span className="text-xs font-medium text-gray-400">Ver detalhes ›</span>
              </div>
            </a>
          )
        })}
      </div>
    </section>
  )
}
