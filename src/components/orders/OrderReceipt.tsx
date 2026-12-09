'use client'

// "Comprovante" da OS no estilo da planilha da loja (com as cores do sistema): compacto para caber numa tela de celular
// e ser enviado ao cliente por print.

import { buildReceiptLines, receiptSubtotal, type ReceiptServiceInput, type ReceiptProductInput } from '@/lib/orders/receipt'
import { orderEquipmentNames } from '@/lib/equipments/order-equipments'
import { discountAmount, formatDiscountPercent, normalizeDiscount } from '@/lib/orders/pricing'

interface OrderReceiptProps {
  /** Página pública: esconde o telefone do cliente (o link pode ser repassado). */
  hideClientPhone?: boolean
  /** Funcionário: sem coluna de valor, desconto VIP e valor final. */
  hideValues?: boolean
  order: {
    orderNumber: string
    description: string | null
    status: 'RECEIVED' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED' | 'PAID'
    totalAmount: number | string
    isVipOrder?: boolean
    /** Desconto em % sobre o subtotal (Decimal da API chega como string). */
    discountPercent?: number | string | null
    createdAt: string
    client: { name: string; phone: string }
    store?: { name: string } | null
    services: ReceiptServiceInput[]
    products?: ReceiptProductInput[]
  }
}

const STATUS_LABEL: Record<OrderReceiptProps['order']['status'], string> = {
  RECEIVED: 'Recebido',
  IN_PROGRESS: 'Em andamento',
  PAUSED: 'Pausado',
  FINISHED: 'Finalizado',
  PAID: 'Pago',
}

const brl = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

const shortDate = (date: string) =>
  // Fuso fixo: a página pública renderiza no servidor (UTC) e hidrata no celular do cliente
  new Date(date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'America/Sao_Paulo' })

const BAR = 'bg-blue-600 text-white font-bold uppercase tracking-wide'

export default function OrderReceipt({ order, hideClientPhone = false, hideValues = false }: OrderReceiptProps) {
  const lines = buildReceiptLines(order.services, order.products ?? [], { hideValues })
  const itemCols = hideValues ? 'grid-cols-1' : 'grid-cols-[1fr_6.5rem]'
  const subtotal = receiptSubtotal(lines)
  const total = Number(order.totalAmount)
  const discountPct = order.isVipOrder ? 0 : normalizeDiscount(order.discountPercent)
  const equipments = orderEquipmentNames(order.services, order.products ?? [])

  return (
    <div className="overflow-hidden rounded-md border border-blue-600 bg-white text-[13px] leading-snug text-gray-900">
      {/* Título */}
      <div className={`${BAR} px-3 py-2 text-center`}>
        <p className="text-sm">Ordem de Serviço Nº {order.orderNumber}</p>
        {order.store?.name && (
          <p className="text-[11px] font-medium normal-case tracking-normal text-blue-100">{order.store.name}</p>
        )}
      </div>

      {/* Cabeçalho: cliente, contato, equipamento, data */}
      <div className={`grid ${hideClientPhone ? 'grid-cols-1' : 'grid-cols-[1fr_auto] divide-x divide-gray-200'} border-b border-gray-200`}>
        <p className="min-w-0 px-2 py-1.5">
          <span className="font-semibold text-gray-900">Cliente: </span>
          <span className="font-bold uppercase text-gray-900">{order.client.name}</span>
        </p>
        {!hideClientPhone && <p className="whitespace-nowrap px-2 py-1.5 text-gray-700">{order.client.phone}</p>}
      </div>
      <div className="grid grid-cols-[1fr_auto] divide-x divide-gray-200 border-b border-gray-200">
        <p className="min-w-0 px-2 py-1.5 text-gray-700">
          Equipamento: <span className="text-gray-900">{equipments.length ? equipments.join(', ') : '—'}</span>
        </p>
        <p className="whitespace-nowrap px-2 py-1.5 text-gray-700">Data: {shortDate(order.createdAt)}</p>
      </div>
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-2 py-1.5 text-gray-700">
        <span>
          Situação:{' '}
          <span className={`font-semibold ${order.status === 'PAID' ? 'text-green-600' : 'text-gray-900'}`}>
            {STATUS_LABEL[order.status]}
          </span>
        </span>
        {order.isVipOrder && <span className="font-semibold text-amber-700">Cliente VIP</span>}
      </div>
      {order.description && (
        <p className="whitespace-pre-line border-b border-gray-200 px-2 py-1.5 text-gray-700">
          Obs.: <span className="text-gray-900">{order.description}</span>
        </p>
      )}

      {/* Itens */}
      <div className={`${BAR} grid ${itemCols} text-xs`}>
        <p className="px-2 py-1.5 text-center">Detalhamento do serviço</p>
        {!hideValues && <p className="px-2 py-1.5 text-center">Valor</p>}
      </div>
      {lines.length === 0 ? (
        <p className="border-b border-gray-200 px-2 py-3 text-center text-gray-500">Nenhum item na OS</p>
      ) : (
        lines.map((line) => (
          <div key={line.key} className={`grid ${itemCols} divide-x divide-gray-200 border-b border-gray-200`}>
            <div className="min-w-0 px-2 py-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 break-words uppercase text-gray-900">{line.name}</span>
                <span className="shrink-0 text-xs text-gray-600">{line.detail}</span>
              </div>
              {line.equipments.length > 0 && (
                <p className="break-words text-[11px] text-gray-500">Equipamento: {line.equipments.join(', ')}</p>
              )}
            </div>
            {!hideValues && <p className="whitespace-nowrap px-2 py-1.5 text-right text-gray-900">{brl(line.amount)}</p>}
          </div>
        ))
      )}

      {!hideValues && order.isVipOrder && subtotal > 0 && (
        <div className="grid grid-cols-[1fr_6.5rem] divide-x divide-gray-200 border-b border-gray-200">
          <p className="px-2 py-1.5 text-right font-medium text-gray-700">DESCONTO VIP =</p>
          <p className="whitespace-nowrap px-2 py-1.5 text-right text-gray-900">-{brl(subtotal)}</p>
        </div>
      )}

      {!hideValues && discountPct > 0 && subtotal > 0 && (
        <>
          <div className="grid grid-cols-[1fr_6.5rem] divide-x divide-gray-200 border-b border-gray-200">
            <p className="px-2 py-1.5 text-right font-medium text-gray-700">SUBTOTAL =</p>
            <p className="whitespace-nowrap px-2 py-1.5 text-right text-gray-900">{brl(subtotal)}</p>
          </div>
          <div className="grid grid-cols-[1fr_6.5rem] divide-x divide-gray-200 border-b border-gray-200">
            <p className="px-2 py-1.5 text-right font-medium text-gray-700">
              DESCONTO ({formatDiscountPercent(discountPct)}) =
            </p>
            <p className="whitespace-nowrap px-2 py-1.5 text-right text-gray-900">-{brl(discountAmount(subtotal, discountPct))}</p>
          </div>
        </>
      )}

      {/* Total */}
      {!hideValues && (
        <div className="grid grid-cols-[1fr_6.5rem]">
          <p className={`${BAR} px-2 py-2 text-center text-sm`}>Valor final</p>
          <p className="whitespace-nowrap px-2 py-2 text-right text-sm font-bold text-green-600">{brl(total)}</p>
        </div>
      )}
    </div>
  )
}
