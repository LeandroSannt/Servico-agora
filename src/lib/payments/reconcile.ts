import type { OrderStatus, OrderPaymentStatus } from '@prisma/client'
import prisma from '@/lib/prisma'
import { AsaasError, type AsaasPayment } from '@/lib/asaas/types'
import { markOrderPaid } from '@/lib/orders/mark-paid'
import { companyAsaasClient } from '@/lib/payments/gateway'
import {
  ASAAS_PAID_STATUSES,
  cancelOpenCharge,
  paidAtFrom,
  paymentBlockState,
  type PaymentBlockState,
} from '@/lib/payments/order-charge'

export type PaymentDecision = {
  status: OrderPaymentStatus
  alert: 'VALOR_DIFERENTE' | 'DUPLICIDADE' | 'ESTORNO' | null
  markPaid: boolean
} | null

const cents = (n: number) => Math.round(n * 100)

const PAID_EVENTS = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']
const REFUND_EVENTS = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']

// Decisão pura sobre a cobrança da OS a partir de um evento do Asaas. null = não muda nada.
export function orderPaymentDecision(
  event: string,
  payment: { status: OrderPaymentStatus; value: number },
  // expectedValue: o valor cobrado (OS + taxas embutidas, se repassa)
  order: { status: OrderStatus; expectedValue: number; paidByOther: boolean },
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
      alert: cents(paidValue) !== cents(order.expectedValue) ? 'VALOR_DIFERENTE' : null,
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

// A cobrança mudou entre a leitura e a gravação (outro webhook ou a sincronização)
class RowChangedError extends Error {}

export async function reconcileOrderPayment(
  companyId: string,
  event: string,
  payment: AsaasPayment,
  retried = false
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

  // Parcelado: o Asaas avisa por parcela, mas a cobrança foi criada com totalValue = valor da linha
  const paidValue = row.installmentCount > 1 ? Number(row.value) : payment.value
  const decision = orderPaymentDecision(
    event,
    { status: row.status, value: Number(row.value) },
    { status: order.status, expectedValue: Number(row.value), paidByOther: order.status === 'PAID' && row.status !== 'PAID' },
    paidValue
  )
  if (!decision) return 'ok'

  // Relê tudo uma única vez quando outro processo mudou a cobrança ou a OS no meio do caminho
  const again = () => (retried ? Promise.resolve<'ok'>('ok') : reconcileOrderPayment(companyId, event, payment, true))

  if (!decision.markPaid) {
    const res = await prisma.orderPayment.updateMany({
      where: { id: row.id, status: row.status },
      data: { status: decision.status, alert: decision.alert, openForOrderId: null },
    })
    return res.count === 0 ? again() : 'ok'
  }

  // A cobrança vira PAID na mesma transação da baixa: se a baixa falhar, ela continua como estava
  const paidAt = paidAtFrom(payment)
  let result: { changed: boolean }
  try {
    result = await markOrderPaid(row.orderId, {
      method: payment.billingType === 'PIX' ? 'PIX_ONLINE' : 'CARTAO_ONLINE',
      now: paidAt,
      onPaid: async (tx) => {
        const res = await tx.orderPayment.updateMany({
          where: { id: row.id, status: row.status },
          data: { status: 'PAID', alert: decision.alert, openForOrderId: null, paidValue, paidAt },
        })
        if (res.count === 0) throw new RowChangedError()
      },
    })
  } catch (e) {
    if (e instanceof RowChangedError) return again()
    throw e
  }
  // A OS já foi baixada por outro (manual ou outro evento): decide de novo com o estado atual
  if (!result.changed) return again()

  // Baixa por uma cobrança que não era a aberta (ex.: antiga, já cancelada): fecha a que ficou aberta
  if (row.openForOrderId !== row.orderId) {
    try {
      await cancelOpenCharge(row.orderId)
    } catch (e) {
      console.error(`[reconcile] falha ao cancelar cobrança aberta da OS ${row.orderId}`, e instanceof Error ? e.message : e)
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
    // Só a falha do Asaas é engolida: erro de banco ou da baixa precisa aparecer
    if (!(e instanceof AsaasError)) throw e
    console.error(`[reconcile] falha ao conferir cobrança no Asaas (OS ${orderId}, status ${e.status})`)
  }
  return paymentBlockState(orderId)
}
