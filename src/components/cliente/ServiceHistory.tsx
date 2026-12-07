'use client'

interface ServiceOrder {
  orderNumber: string
  status: string
  createdAt: string
  totalAmount: number
  isVipOrder: boolean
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

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

const statusLabels: Record<string, string> = {
  RECEIVED: 'Recebida',
  IN_PROGRESS: 'Em andamento',
  PAUSED: 'Pausada',
  FINISHED: 'Finalizada',
  PAID: 'Paga',
}

export default function ServiceHistory({ serviceHistory }: Props) {
  if (serviceHistory.length === 0) {
    return (
      <section className="rounded-xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Histórico de serviços</h2>
        <p className="text-sm text-gray-500">Nenhum serviço realizado ainda.</p>
      </section>
    )
  }

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-gray-700">Histórico de serviços</h2>
      <div className="space-y-2">
        {serviceHistory.map((order) => (
          <div key={order.orderNumber} className="rounded-lg border border-gray-100 p-3">
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">
                  {order.services.map((s) => s.name).join(', ') || 'Serviço'}
                </p>
                <p className="text-xs text-gray-500">
                  {order.services.flatMap((s) => s.equipments).filter(Boolean).join(', ') || 'Sem equipamento vinculado'}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-medium text-gray-900">
                  {order.isVipOrder ? 'VIP' : formatCurrency(order.totalAmount)}
                </p>
                <p className="text-xs text-gray-500">{formatDate(order.createdAt)}</p>
              </div>
            </div>
            <div className="mt-1">
              <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                order.status === 'PAID' ? 'bg-green-50 text-green-700'
                  : order.status === 'FINISHED' ? 'bg-blue-50 text-blue-700'
                  : order.status === 'IN_PROGRESS' ? 'bg-yellow-50 text-yellow-700'
                  : order.status === 'PAUSED' ? 'bg-amber-50 text-amber-700'
                  : 'bg-gray-50 text-gray-700'
              }`}>
                {statusLabels[order.status] || order.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
