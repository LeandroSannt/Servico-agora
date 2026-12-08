'use client'

import OrderProgress from '@/components/orders/OrderProgress'
import type { ProgressStep } from '@/lib/orders/progress'

interface ActiveOrder {
  id: string
  orderNumber: string
  status: string
  pausedReason: string | null
  steps: ProgressStep[]
  services: string[]
  equipments: string[]
}

interface Props {
  orders: ActiveOrder[]
}

/** Uma frase sobre o momento da OS, no tom de quem está esperando a bike. */
function statusMessage(order: ActiveOrder): { text: string; className: string } {
  switch (order.status) {
    case 'RECEIVED':
      return { text: 'Recebemos seu equipamento. O serviço começa em breve.', className: 'text-gray-600' }
    case 'PAUSED':
      return {
        text: order.pausedReason ? `Serviço pausado: ${order.pausedReason}` : 'Serviço pausado.',
        className: 'text-amber-700',
      }
    case 'FINISHED':
      return { text: 'Pronto! Já pode vir buscar.', className: 'font-semibold text-green-700' }
    default:
      return { text: 'Serviço em andamento na oficina.', className: 'text-gray-600' }
  }
}

/** OS do cliente que estão na oficina (ou prontas há poucos dias), com o andamento de cada uma. */
export default function ActiveOrders({ orders }: Props) {
  if (orders.length === 0) return null

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-4">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FC4C02] opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FC4C02]" />
        </span>
        <h2 className="text-sm font-bold text-gray-900">Na oficina agora</h2>
        <span className="ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
          {orders.length}
        </span>
      </div>

      <ul className="divide-y divide-gray-100">
        {orders.map((order) => {
          const message = statusMessage(order)
          return (
            // Celular: título + botão, andamento e frase empilhados. Desktop: tudo numa linha,
            // com título/frase à esquerda, andamento no meio e o botão à direita
            <li
              key={order.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_20rem_auto] lg:gap-x-6 lg:py-3.5"
            >
              <div className="col-start-1 row-start-1 min-w-0 lg:self-end">
                <p className="truncate text-sm font-semibold text-gray-900 lg:whitespace-normal">
                  {order.services.join(', ') || 'Serviço'}
                </p>
                <p className="mt-0.5 text-xs text-gray-400">
                  {[...order.equipments, `OS #${order.orderNumber}`].join(' · ')}
                </p>
              </div>
              {/* <a> comum: abrir gera o acesso público da OS, e o next/link faria prefetch */}
              <a
                href={`/cliente/os/${order.id}`}
                className="col-start-2 row-start-1 shrink-0 self-start rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 lg:col-start-3 lg:row-span-2 lg:self-center"
              >
                Ver detalhes
              </a>

              <div className="col-span-2 row-start-2 mx-auto mt-4 w-full max-w-md lg:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-center">
                <OrderProgress steps={order.steps} />
              </div>

              <p
                className={`col-span-2 row-start-3 mt-3 text-sm lg:col-span-1 lg:col-start-1 lg:row-start-2 lg:mt-1 lg:self-start ${message.className}`}
              >
                {message.text}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
