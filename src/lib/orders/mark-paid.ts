import type { Prisma, ServiceOrderPaymentMethod } from '@prisma/client'
import prisma from '@/lib/prisma'
import { sendOrderPaidWhatsApp } from '@/lib/whatsapp'
import { loadOrderEquipmentKm, syncOrderMaintenance } from '@/lib/strava/order-maintenance'
import { orderServicesInclude, orderProductsInclude, displayServiceName, chargedPrice } from '@/lib/packages/order-include'

export interface MarkPaidCompletion {
  kmByEquipment?: Record<string, number>
  recommendations?: Record<string, string>
}

export interface MarkPaidOptions {
  method: ServiceOrderPaymentMethod
  now?: Date
  // Km confirmado no balcão e recomendações (só o PATCH manual envia); o km vale sobre o sugerido
  completion?: MarkPaidCompletion
  // Roda na mesma transação logo depois da baixa (ex.: a cobrança do gateway vira PAID junto);
  // se lançar erro, a baixa inteira é desfeita
  onPaid?: (tx: Prisma.TransactionClient) => Promise<void>
}

const isDone = (status: string) => status === 'FINISHED' || status === 'PAID'

// Baixa compartilhada da OS (manual e pelo gateway). Idempotente: OS já paga não tem efeitos.
export async function markOrderPaid(orderId: string, opts: MarkPaidOptions): Promise<{ changed: boolean }> {
  const now = opts.now ?? new Date()

  const current = await prisma.serviceOrder.findUnique({
    where: { id: orderId },
    select: { status: true, finishedAt: true },
  })
  if (!current || current.status === 'PAID') return { changed: false }

  // Ao concluir a OS: km por bike (o confirmado vale sobre o do Strava); a busca fica fora da transação
  const isCompleting = !isDone(current.status)
  const kmByEquipment: Record<string, number> = {}
  if (isCompleting) {
    for (const e of await loadOrderEquipmentKm(orderId)) {
      if (e.suggestedKm !== null) kmByEquipment[e.id] = e.suggestedKm
    }
    Object.assign(kmByEquipment, opts.completion?.kmByEquipment)
  }

  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.serviceOrder.updateMany({
      where: { id: orderId, status: { not: 'PAID' } },
      data: {
        status: 'PAID',
        paidAt: now,
        statusChangedAt: now,
        paymentMethod: opts.method,
        pausedReason: null,
        ...(current.finishedAt ? {} : { finishedAt: now }),
      },
    })
    if (res.count === 0) return false
    if (opts.onPaid) await opts.onPaid(tx)
    if (isCompleting) await syncOrderMaintenance(tx, orderId, kmByEquipment, opts.completion?.recommendations)
    return true
  })
  if (!changed) return { changed: false }

  await sendReceipt(orderId)
  return { changed: true }
}

// Recibo por WhatsApp: erro só logado, nunca falha a baixa
async function sendReceipt(orderId: string) {
  try {
    const order = await prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        client: true,
        store: { include: { company: true } },
        services: orderServicesInclude,
        products: orderProductsInclude,
      },
    })
    if (!order?.client.phone) return
    await sendOrderPaidWhatsApp({
      clientName: order.client.name,
      clientPhone: order.client.phone,
      clientEmail: order.client.email,
      orderNumber: order.orderNumber,
      storeName: order.store.name,
      companyName: order.store.company.name,
      companyId: order.store.company.id,
      services: order.services.map((s) => ({
        name: displayServiceName(s),
        price: chargedPrice(s),
        quantity: s.quantity,
        description: s.description,
        equipments: s.equipments.map((e) => e.equipment.name),
      })),
      products: order.products.map((p) => ({
        name: p.name,
        quantity: p.quantity,
        unitPrice: Number(p.unitPrice),
      })),
      totalAmount: Number(order.totalAmount),
      discountPercent: order.isVipOrder ? 0 : Number(order.discountPercent),
      description: order.description,
      createdAt: order.createdAt,
      finishedAt: order.finishedAt,
      paidAt: order.paidAt,
    })
  } catch (error) {
    console.error('Erro ao enviar WhatsApp com PDF:', error)
  }
}
