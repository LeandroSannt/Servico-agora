import type { OrderPayment, OrderPaymentStatus, ServiceOrderPaymentMethod } from '@prisma/client'
import prisma from '@/lib/prisma'
import { isValidCpfCnpj, onlyDigits } from '@/lib/validations/document'
import { companyAsaasClient, loadGatewayView } from '@/lib/payments/gateway'
import type { AsaasClient } from '@/lib/asaas/client'
import { chargeTotal, installmentValue, NO_PRICING } from '@/lib/payments/labels'
import { ASAAS_PAID_STATUSES, closeChargeWith, onlineMethod, paidAtFrom } from '@/lib/payments/close-charge'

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
  // Gateway da matriz ativo (a finalização usa para perguntar sobre o repasse)
  gatewayActive: boolean
  // Valor cobrado em cada forma de pagamento: OS + taxas do Asaas embutidas (se a OS repassa)
  options: PaymentOptions
  needsDocument: boolean
  charge: ChargeView | null
  paid: { paidAt: string; method: ServiceOrderPaymentMethod | null } | null
  // Só as rotas da equipe expõem
  alerts: string[]
}

export type PaymentOptions = {
  pix: number
  card: { installments: number; total: number; installmentValue: number }[]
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

export { ASAAS_PAID_STATUSES, paidAtFrom }

// O Asaas devolve a validade do Pix como "YYYY-MM-DD HH:mm:ss" (horário de Brasília)
function parseExpiration(s: string | null | undefined): Date | null {
  if (!s) return null
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(' ', 'T')}-03:00` : s
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

// Cancela com a chave atual da empresa (ver closeChargeWith)
async function closeCharge(p: OrderPayment, client?: AsaasClient | null): Promise<boolean> {
  const asaas = client === undefined ? await companyAsaasClient(p.companyId).catch(() => null) : client
  return closeChargeWith(p, asaas)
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

  const gateway = await loadGatewayView(order.store.companyId)
  // Taxas só quando a OS foi finalizada com repasse
  const pricing = order.passPaymentCosts ? gateway.pricing : NO_PRICING

  // O valor da OS (ou o repasse) mudou depois da cobrança: ela não vale mais
  const staleCharge =
    !!open &&
    (cents(Number(open.baseValue ?? open.value)) !== cents(total) ||
      cents(Number(open.value)) !== cents(chargeTotal(total, open.method, open.installmentCount, pricing)))
  if (open && order.status !== 'PAID' && staleCharge) {
    // Já estava paga no Asaas: a OS foi baixada por ela, recalcula com o estado novo
    if ((await closeCharge(open)) && !reloaded) return loadState(orderId, true)
    open = null
  }

  // Cobrança já paga (ex.: OS reaberta depois do pagamento online): não cobra de novo
  const paidCharge = payments.find((p) => p.status === 'PAID') ?? null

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
    gatewayActive: gateway.status === 'ATIVO',
    // Sem o que cobrar (OS paga, zerada, VIP...): nenhuma opção, para não mostrar só a taxa
    options: reason !== null ? { pix: 0, card: [] } : {
      pix: chargeTotal(total, 'PIX', 1, pricing),
      card: Array.from({ length: Math.max(1, gateway.maxInstallments) }, (_, i) => {
        const value = chargeTotal(total, 'CREDIT_CARD', i + 1, pricing)
        return { installments: i + 1, total: value, installmentValue: installmentValue(value, i + 1) }
      }),
    },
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
      passPaymentCosts: true,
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

  // Cliente no Asaas: criado uma vez. O documento informado fica no cadastro do cliente (que
  // não tinha um válido), para a próxima cobrança não pedir de novo.
  const digits = onlyDigits(document)
  let customerId = order.client.asaasCustomerId
  const clientData: { document?: string; asaasCustomerId?: string } = {}
  if (state.needsDocument) clientData.document = digits
  if (!customerId) {
    customerId = (await asaas.createCustomer({ name: order.client.name, cpfCnpj: digits, externalReference: order.client.id })).id
    clientData.asaasCustomerId = customerId
  }
  if (Object.keys(clientData).length) await prisma.client.update({ where: { id: order.client.id }, data: clientData })

  // Valor cobrado: o calculado para a opção que o cliente viu antes de escolher
  const total = input.method === 'PIX' ? state.options.pix : state.options.card[installments - 1].total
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
        baseValue: state.total,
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
