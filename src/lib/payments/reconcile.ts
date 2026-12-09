import type { OrderStatus, OrderPaymentStatus } from '@prisma/client'
import prisma from '@/lib/prisma'
import type { AsaasPayment } from '@/lib/asaas/types'
import { markOrderPaid } from '@/lib/orders/mark-paid'
import { companyAsaasClient } from '@/lib/payments/gateway'
import { paymentBlockState, type PaymentBlockState } from '@/lib/payments/order-charge'

export type PaymentDecision = {
  status: OrderPaymentStatus
  alert: 'VALOR_DIFERENTE' | 'DUPLICIDADE' | 'ESTORNO' | null
  markPaid: boolean
} | null

const cents = (n: number) => Math.round(n * 100)

const PAID_EVENTS = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']
const REFUND_EVENTS = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']
const ASAAS_PAID_STATUSES = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']

// Decisão pura sobre a cobrança da OS a partir de um evento do Asaas. null = não muda nada.
export function orderPaymentDecision(
  event: string,
  payment: { status: OrderPaymentStatus; value: number },
  order: { status: OrderStatus; totalAmount: number; paidByOther: boolean },
  paidValue: number
): PaymentDecision {
  if (PAID_EVENTS.includes(event)) {
    if (payment.status === 'PAID') return null
    // OS já baixada por outro meio: o dinheiro entrou duas vezes, a equipe decide o estorno
    if (order.paidByOther) return { status: 'DUPLICATE', alert: 'DUPLICIDADE', markPaid: false }
    if (order.status === 'PAID') return null
    // FINISHED ou reaberta (ex.: voltou para IN_PROGRESS depois da cobrança): baixa do mesmo jeito
    return {
      status: 'PAID',
      alert: cents(paidValue) !== cents(order.totalAmount) ? 'VALOR_DIFERENTE' : null,
      markPaid: true,
    }
  }
  if (REFUND_EVENTS.includes(event)) {
    if (payment.status === 'REFUNDED') return null
    return { status: 'REFUNDED', alert: 'ESTORNO', markPaid: false }
  }
  if (event === 'PAYMENT_DELETED' && payment.status === 'PENDING') {
    return { status: 'CANCELED', alert: null, markPaid: false }
  }
  return null
}

// Data de confirmação do Asaas (YYYY-MM-DD ou ISO); só data = meio-dia de Brasília
function paidAtFrom(payment: AsaasPayment, now: Date): Date {
  const raw = payment.confirmedDate || payment.paymentDate
  if (!raw) return now
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00-03:00` : raw)
  return Number.isNaN(d.getTime()) ? now : d
}

export async function reconcileOrderPayment(
  companyId: string,
  event: string,
  payment: AsaasPayment
): Promise<'ignorado' | 'ok'> {
  const row = await prisma.orderPayment.findFirst({
    where: {
      OR: [
        { asaasPaymentId: payment.id },
        ...(payment.installment ? [{ asaasInstallmentId: payment.installment }] : []),
      ],
    },
  })
  if (!row || row.companyId !== companyId) return 'ignorado'

  const order = await prisma.serviceOrder.findUnique({
    where: { id: row.orderId },
    select: { status: true, totalAmount: true },
  })
  if (!order) return 'ignorado'

  // Parcelado: o Asaas avisa por parcela; o valor pago é o da cobrança inteira
  const paidValue = row.installmentCount > 1 ? Math.round(payment.value * row.installmentCount * 100) / 100 : payment.value
  const decision = orderPaymentDecision(
    event,
    { status: row.status, value: Number(row.value) },
    { status: order.status, totalAmount: Number(order.totalAmount), paidByOther: order.status === 'PAID' && row.status !== 'PAID' },
    paidValue
  )
  if (!decision) return 'ok'

  const now = new Date()
  const becamePaid = decision.status === 'PAID'
  await prisma.orderPayment.update({
    where: { id: row.id },
    data: {
      status: decision.status,
      alert: decision.alert,
      openForOrderId: null,
      ...(becamePaid ? { paidValue, paidAt: paidAtFrom(payment, now) } : {}),
    },
  })

  if (decision.markPaid) {
    try {
      await markOrderPaid(row.orderId, { method: payment.billingType === 'PIX' ? 'PIX_ONLINE' : 'CARTAO_ONLINE' })
    } catch (e) {
      // Desfaz para o reenvio do Asaas conseguir baixar a OS
      await prisma.orderPayment.update({
        where: { id: row.id },
        data: {
          status: row.status,
          alert: row.alert,
          openForOrderId: row.openForOrderId,
          paidValue: row.paidValue,
          paidAt: row.paidAt,
        },
      })
      throw e
    }
  }
  return 'ok'
}

// Confere no Asaas se a cobrança aberta da OS já foi paga (webhook atrasado) e devolve o estado atual
export async function syncOrderCharge(orderId: string): Promise<PaymentBlockState> {
  try {
    const open = await prisma.orderPayment.findFirst({ where: { orderId, openForOrderId: orderId, status: 'PENDING' } })
    if (open?.asaasPaymentId) {
      const client = await companyAsaasClient(open.companyId)
      if (client) {
        const payment = await client.getPayment(open.asaasPaymentId)
        if (ASAAS_PAID_STATUSES.includes(payment.status)) {
          await reconcileOrderPayment(open.companyId, 'PAYMENT_RECEIVED', payment)
        }
      }
    }
  } catch (e) {
    const status = (e as { status?: unknown } | null)?.status
    console.error(`[reconcile] falha ao conferir cobrança no Asaas (OS ${orderId}, status ${typeof status === 'number' ? status : 'desconhecido'})`)
  }
  return paymentBlockState(orderId)
}
