import type { OrderPayment, ServiceOrderPaymentMethod } from '@prisma/client'
import prisma from '@/lib/prisma'
import type { AsaasClient } from '@/lib/asaas/client'
import type { AsaasPayment } from '@/lib/asaas/types'
import { markOrderPaid } from '@/lib/orders/mark-paid'

// Fechamento de uma cobrança da OS. Fica fora de order-charge para o gateway (troca/remoção da
// chave) usar o mesmo caminho sem importação circular.

export const ASAAS_PAID_STATUSES = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']

const ONLINE_METHODS: ServiceOrderPaymentMethod[] = ['PIX_ONLINE', 'CARTAO_ONLINE']

const cents = (n: number) => Math.round(n * 100)

// Data de confirmação do Asaas (YYYY-MM-DD ou ISO); só data = meio-dia de Brasília
export function paidAtFrom(payment: AsaasPayment, now: Date = new Date()): Date {
  const raw = payment.confirmedDate || payment.paymentDate
  if (!raw) return now
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00-03:00` : raw)
  return Number.isNaN(d.getTime()) ? now : d
}

export const onlineMethod = (billingType: string | undefined): ServiceOrderPaymentMethod =>
  billingType === 'PIX' ? 'PIX_ONLINE' : 'CARTAO_ONLINE'

function errStatus(e: unknown): string {
  const s = (e as { status?: unknown } | null)?.status
  return typeof s === 'number' ? String(s) : 'desconhecido'
}

// A cobrança mudou entre a leitura e a gravação: quem mudou decide o resultado
class RowChangedError extends Error {}

// O cancelamento falhou: confere se é porque a cobrança já foi paga
async function paidInAsaas(asaas: AsaasClient, p: OrderPayment): Promise<AsaasPayment | null> {
  if (!p.asaasPaymentId) return null
  try {
    const payment = await asaas.getPayment(p.asaasPaymentId)
    return payment && ASAAS_PAID_STATUSES.includes(payment.status) ? payment : null
  } catch (e) {
    console.error(`[order-charge] falha ao consultar cobrança no Asaas (OS ${p.orderId}, status ${errStatus(e)})`)
    return null
  }
}

function findOrder(orderId: string) {
  return prisma.serviceOrder.findUnique({
    where: { id: orderId },
    select: { status: true, totalAmount: true, paymentMethod: true },
  })
}

// Cobrança paga no Asaas nunca vira CANCELED.
// - OS ainda aberta: baixa por ela, com a cobrança virando PAID na mesma transação.
// - OS já paga no balcão (MANUAL): só registra o pagamento, sem baixar de novo.
// - OS já paga por outra cobrança online: o dinheiro entrou duas vezes, vira DUPLICIDADE.
// Toda gravação exige a cobrança no status lido; se outro processo mudou, fica como ele deixou.
async function recordPaidCharge(p: OrderPayment, payment: AsaasPayment) {
  const paidValue = p.installmentCount > 1 ? Number(p.value) : payment.value
  const paidAt = paidAtFrom(payment)
  const paidData = { status: 'PAID' as const, openForOrderId: null, paidValue, paidAt }
  let order = await findOrder(p.orderId)
  if (order && order.status !== 'PAID') {
    const alert = cents(paidValue) !== cents(Number(order.totalAmount)) ? 'VALOR_DIFERENTE' : null
    try {
      const { changed } = await markOrderPaid(p.orderId, {
        method: onlineMethod(payment.billingType),
        now: paidAt,
        onPaid: async (tx) => {
          const res = await tx.orderPayment.updateMany({ where: { id: p.id, status: p.status }, data: { ...paidData, alert } })
          if (res.count === 0) throw new RowChangedError()
        },
      })
      if (changed) return
    } catch (e) {
      if (e instanceof RowChangedError) return
      throw e
    }
    // Outra baixa ganhou no meio do caminho: decide pela forma com que a OS foi paga
    order = await findOrder(p.orderId)
  }
  const paidOnline = !!order?.paymentMethod && ONLINE_METHODS.includes(order.paymentMethod)
  await prisma.orderPayment.updateMany({
    where: { id: p.id, status: p.status },
    data: paidOnline
      ? { status: 'DUPLICATE', alert: 'DUPLICIDADE', openForOrderId: null }
      : { ...paidData, alert: null },
  })
}

// Cancela no Asaas com o cliente dado e fecha a cobrança local, liberando a OS para outra. Se o
// Asaas recusar o cancelamento porque a cobrança já foi paga, grava o pagamento e devolve true.
export async function closeChargeWith(p: OrderPayment, asaas: AsaasClient | null): Promise<boolean> {
  if (asaas) {
    try {
      if (p.asaasInstallmentId) await asaas.cancelInstallment(p.asaasInstallmentId)
      else if (p.asaasPaymentId) await asaas.cancelPayment(p.asaasPaymentId)
    } catch (e) {
      console.error(`[order-charge] falha ao cancelar cobrança no Asaas (OS ${p.orderId}, status ${errStatus(e)})`)
      const paid = await paidInAsaas(asaas, p)
      if (paid) {
        await recordPaidCharge(p, paid)
        return true
      }
    }
  }
  await prisma.orderPayment.updateMany({
    where: { id: p.id, status: p.status },
    data: { status: 'CANCELED', openForOrderId: null },
  })
  return false
}
