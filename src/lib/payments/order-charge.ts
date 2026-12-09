import type { OrderPayment, OrderPaymentStatus, ServiceOrderPaymentMethod } from '@prisma/client'
import prisma from '@/lib/prisma'
import { isValidCpfCnpj, onlyDigits } from '@/lib/validations/document'
import { companyAsaasClient, loadGatewayView } from '@/lib/payments/gateway'
import type { AsaasClient } from '@/lib/asaas/client'
import type { AsaasPayment } from '@/lib/asaas/types'
import { installmentValue } from '@/lib/payments/labels'
import { markOrderPaid } from '@/lib/orders/mark-paid'

export type ChargeView = {
  id: string
  method: 'PIX' | 'CREDIT_CARD'
  status: OrderPaymentStatus
  value: number
  installmentCount: number
  installmentValue: number
  invoiceUrl: string | null
  pixPayload: string | null
  pixImage: string | null
  pixExpiresAt: string | null
  paidAt: string | null
}

export type PaymentBlockState = {
  available: boolean
  reason: 'NAO_FINALIZADA' | 'SEM_VALOR' | 'VIP' | 'GATEWAY_INATIVO' | 'PAGA' | null
  total: number
  maxInstallments: number
  needsDocument: boolean
  charge: ChargeView | null
  paid: { paidAt: string; method: ServiceOrderPaymentMethod | null } | null
  // Só as rotas da equipe expõem
  alerts: string[]
}

export type ChargeErrorCode = 'INDISPONIVEL' | 'DOCUMENTO_INVALIDO' | 'PARCELAS_INVALIDAS'

export class ChargeError extends Error {
  code: ChargeErrorCode
  constructor(code: ChargeErrorCode, message: string) {
    super(message)
    this.name = 'ChargeError'
    this.code = code
  }
}

const UNAVAILABLE = () => new ChargeError('INDISPONIVEL', 'Pagamento online indisponível para esta OS')

const cents = (n: number) => Math.round(n * 100)

export { installmentValue }

// Hoje em America/Sao_Paulo + 3 dias, como YYYY-MM-DD (não depende do fuso do servidor)
export function dueDateFrom(now: Date = new Date()): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const [y, mo, d] = today.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, d + 3)).toISOString().slice(0, 10)
}

function errStatus(e: unknown): string {
  const s = (e as { status?: unknown } | null)?.status
  return typeof s === 'number' ? String(s) : 'desconhecido'
}

function isUniqueViolation(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === 'P2002'
}

function toChargeView(p: OrderPayment): ChargeView {
  const value = Number(p.value)
  return {
    id: p.id,
    method: p.method,
    status: p.status,
    value,
    installmentCount: p.installmentCount,
    installmentValue: installmentValue(value, p.installmentCount),
    invoiceUrl: p.invoiceUrl,
    pixPayload: p.pixPayload,
    pixImage: p.pixImage,
    pixExpiresAt: p.pixExpiresAt ? p.pixExpiresAt.toISOString() : null,
    paidAt: p.paidAt ? p.paidAt.toISOString() : null,
  }
}

export const ASAAS_PAID_STATUSES = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']

// Data de confirmação do Asaas (YYYY-MM-DD ou ISO); só data = meio-dia de Brasília
export function paidAtFrom(payment: AsaasPayment, now: Date = new Date()): Date {
  const raw = payment.confirmedDate || payment.paymentDate
  if (!raw) return now
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00-03:00` : raw)
  return Number.isNaN(d.getTime()) ? now : d
}

// O Asaas devolve a validade do Pix como "YYYY-MM-DD HH:mm:ss" (horário de Brasília)
function parseExpiration(s: string | null | undefined): Date | null {
  if (!s) return null
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(' ', 'T')}-03:00` : s
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

const onlineMethod = (billingType: string | undefined): ServiceOrderPaymentMethod =>
  billingType === 'PIX' ? 'PIX_ONLINE' : 'CARTAO_ONLINE'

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

// Cobrança paga no Asaas nunca vira CANCELED. OS já paga (ex.: baixa manual): só registra o
// pagamento, sem baixar de novo. OS ainda aberta: baixa por ela, na mesma transação.
async function recordPaidCharge(p: OrderPayment, payment: AsaasPayment) {
  const paidValue = p.installmentCount > 1 ? Number(p.value) : payment.value
  const paidAt = paidAtFrom(payment)
  const paidData = { status: 'PAID' as const, openForOrderId: null, paidValue, paidAt }
  const order = await prisma.serviceOrder.findUnique({ where: { id: p.orderId }, select: { status: true, totalAmount: true } })
  if (order && order.status !== 'PAID') {
    const alert = cents(paidValue) !== cents(Number(order.totalAmount)) ? 'VALOR_DIFERENTE' : null
    const { changed } = await markOrderPaid(p.orderId, {
      method: onlineMethod(payment.billingType),
      now: paidAt,
      onPaid: async (tx) => {
        await tx.orderPayment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { ...paidData, alert } })
      },
    })
    if (changed) return
  }
  await prisma.orderPayment.update({ where: { id: p.id }, data: { ...paidData, alert: null } })
}

// Cancela no Asaas e fecha a cobrança local, liberando a OS para outra. Se o Asaas recusar o
// cancelamento porque a cobrança já foi paga, grava o pagamento. Devolve true nesse caso.
async function closeCharge(p: OrderPayment, client?: AsaasClient | null): Promise<boolean> {
  const asaas = client === undefined ? await companyAsaasClient(p.companyId).catch(() => null) : client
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
  await prisma.orderPayment.update({ where: { id: p.id }, data: { status: 'CANCELED', openForOrderId: null } })
  return false
}

async function loadState(orderId: string, reloaded = false): Promise<{
  order: NonNullable<Awaited<ReturnType<typeof findOrder>>>
  state: PaymentBlockState
  open: OrderPayment | null
}> {
  const order = await findOrder(orderId)
  if (!order) throw UNAVAILABLE()

  const total = Number(order.totalAmount)
  const payments = await prisma.orderPayment.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } })
  const alerts = payments.map((p) => p.alert).filter((a): a is string => !!a)
  let open = payments.find((p) => p.openForOrderId === orderId && p.status === 'PENDING') ?? null

  // O valor da OS mudou depois da cobrança: ela não vale mais
  if (open && order.status !== 'PAID' && cents(Number(open.value)) !== cents(total)) {
    // Já estava paga no Asaas: a OS foi baixada por ela, recalcula com o estado novo
    if ((await closeCharge(open)) && !reloaded) return loadState(orderId, true)
    open = null
  }

  // Cobrança já paga (ex.: OS reaberta depois do pagamento online): não cobra de novo
  const paidCharge = payments.find((p) => p.status === 'PAID') ?? null

  const gateway = await loadGatewayView(order.store.companyId)
  let reason: PaymentBlockState['reason'] = null
  if (order.status === 'PAID' || paidCharge) reason = 'PAGA'
  else if (order.status !== 'FINISHED') reason = 'NAO_FINALIZADA'
  else if (order.isVipOrder) reason = 'VIP'
  else if (!(total > 0)) reason = 'SEM_VALOR'
  else if (gateway.status !== 'ATIVO') reason = 'GATEWAY_INATIVO'

  let paid: PaymentBlockState['paid'] = null
  if (order.status === 'PAID' && order.paidAt) paid = { paidAt: order.paidAt.toISOString(), method: order.paymentMethod }
  else if (paidCharge?.paidAt) paid = { paidAt: paidCharge.paidAt.toISOString(), method: onlineMethod(paidCharge.method) }

  const state: PaymentBlockState = {
    available: reason === null,
    reason,
    total,
    maxInstallments: gateway.maxInstallments,
    needsDocument: !isValidCpfCnpj(order.client.document ?? ''),
    charge: open ? toChargeView(open) : null,
    paid,
    alerts,
  }
  return { order, state, open }
}

function findOrder(orderId: string) {
  return prisma.serviceOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      isVipOrder: true,
      totalAmount: true,
      paidAt: true,
      paymentMethod: true,
      store: { select: { name: true, companyId: true } },
      client: { select: { id: true, name: true, document: true, asaasCustomerId: true } },
    },
  })
}

export async function paymentBlockState(orderId: string): Promise<PaymentBlockState> {
  return (await loadState(orderId)).state
}

export async function cancelOpenCharge(orderId: string): Promise<void> {
  const open = await prisma.orderPayment.findFirst({ where: { orderId, openForOrderId: orderId, status: 'PENDING' } })
  if (open) await closeCharge(open)
}

export async function createOrderCharge(
  orderId: string,
  input: { method: 'PIX' | 'CREDIT_CARD'; installments?: number; document?: string }
): Promise<ChargeView> {
  const { order, state, open } = await loadState(orderId)
  if (!state.available) throw UNAVAILABLE()

  const installments = input.method === 'PIX' ? 1 : (input.installments ?? 1)
  if (!Number.isInteger(installments) || installments < 1 || installments > state.maxInstallments) {
    throw new ChargeError('PARCELAS_INVALIDAS', 'Número de parcelas inválido')
  }

  const storedDocument = order.client.document?.trim() || null
  const document = state.needsDocument ? input.document ?? '' : storedDocument!
  if (!isValidCpfCnpj(document)) throw new ChargeError('DOCUMENTO_INVALIDO', 'CPF ou CNPJ inválido')

  // Mesma forma e parcelas: devolve a aberta, menos Pix vencido (aí gera outro)
  const pixExpired = open?.method === 'PIX' && !!open.pixExpiresAt && open.pixExpiresAt.getTime() < Date.now()
  if (open && open.method === input.method && open.installmentCount === installments && !pixExpired) return toChargeView(open)

  const asaas = await companyAsaasClient(order.store.companyId)
  if (!asaas) throw UNAVAILABLE()

  // A antiga já tinha sido paga: a OS foi baixada por ela, não cria outra
  if (open && (await closeCharge(open, asaas))) throw UNAVAILABLE()

  // Cliente no Asaas: criado uma vez; o documento só é gravado se o cadastro não tinha um
  const digits = onlyDigits(document)
  let customerId = order.client.asaasCustomerId
  const clientData: { document?: string; asaasCustomerId?: string } = {}
  if (!storedDocument) clientData.document = digits
  if (!customerId) {
    customerId = (await asaas.createCustomer({ name: order.client.name, cpfCnpj: digits, externalReference: order.client.id })).id
    clientData.asaasCustomerId = customerId
  }
  if (Object.keys(clientData).length) await prisma.client.update({ where: { id: order.client.id }, data: clientData })

  const total = state.total
  const created = await asaas.createPayment({
    customer: customerId,
    billingType: input.method,
    dueDate: dueDateFrom(),
    description: `OS Nº ${order.orderNumber} - ${order.store.name}`,
    externalReference: orderId,
    ...(installments > 1 ? { installmentCount: installments, totalValue: total } : { value: total }),
  })

  const undo = async () => {
    try {
      if (created.installment) await asaas.cancelInstallment(created.installment)
      else await asaas.cancelPayment(created.id)
    } catch (e) {
      console.error(`[order-charge] falha ao desfazer cobrança no Asaas (OS ${orderId}, status ${errStatus(e)})`)
    }
  }

  try {
    let pix: { payload: string; image: string; expiresAt: Date | null } | null = null
    if (input.method === 'PIX') {
      const qr = await asaas.getPixQrCode(created.id)
      pix = { payload: qr.payload, image: qr.encodedImage, expiresAt: parseExpiration(qr.expirationDate) }
    }
    const row = await prisma.orderPayment.create({
      data: {
        companyId: order.store.companyId,
        orderId,
        method: input.method,
        installmentCount: installments,
        value: total,
        asaasPaymentId: created.id,
        asaasInstallmentId: created.installment,
        openForOrderId: orderId,
        invoiceUrl: created.invoiceUrl,
        pixPayload: pix?.payload ?? null,
        pixImage: pix?.image ?? null,
        pixExpiresAt: pix?.expiresAt ?? null,
      },
    })
    return toChargeView(row)
  } catch (e) {
    await undo()
    if (isUniqueViolation(e)) {
      // Outra requisição criou a cobrança aberta primeiro: devolve a dela
      const winner = await prisma.orderPayment.findFirst({ where: { orderId, openForOrderId: orderId, status: 'PENDING' } })
      if (winner) return toChargeView(winner)
    }
    throw e
  }
}
