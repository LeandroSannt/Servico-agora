import type { InvoiceStatus } from '@prisma/client'
import prisma from '@/lib/prisma'
import { platformAsaas } from '@/lib/asaas/client'
import { graceDays, nextDueDate, todayInSaoPaulo } from './dates'
import { billingState } from './state'
import type { BillingInput, BillingState } from './state'
import { invoiceStatusFromPayment } from './webhook'

/** Erro de regra de negócio com o status HTTP que a rota deve devolver. */
export class BillingError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'BillingError'
    this.status = status
  }
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10)

/** Só as faturas da assinatura atual contam; as de assinaturas canceladas ficam apenas no histórico. */
function currentInvoices<T extends { asaasSubscriptionId: string | null }>(sub: {
  asaasSubscriptionId: string | null
  invoices: T[]
}): T[] {
  if (!sub.asaasSubscriptionId) return []
  return sub.invoices.filter((i) => i.asaasSubscriptionId === sub.asaasSubscriptionId)
}

export function toBillingInput(
  sub: {
    asaasSubscriptionId: string | null
    canceledAt: Date | null
    manualBlockedAt: Date | null
    accessGrantedUntil: Date | null
    invoices: { status: InvoiceStatus; dueDate: Date; asaasSubscriptionId: string | null }[]
  } | null
): BillingInput {
  if (!sub) {
    return { hasSubscription: false, canceled: false, manualBlocked: false, accessGrantedUntil: null, oldestOverdueDueDate: null }
  }
  const overdue = currentInvoices(sub)
    .filter((i) => i.status === 'OVERDUE')
    .map((i) => dayOf(i.dueDate))
    .sort()
  return {
    hasSubscription: !!sub.asaasSubscriptionId,
    canceled: sub.canceledAt !== null,
    manualBlocked: sub.manualBlockedAt !== null,
    accessGrantedUntil: sub.accessGrantedUntil ? dayOf(sub.accessGrantedUntil) : null,
    oldestOverdueDueDate: overdue[0] ?? null,
  }
}

export async function loadBillingState(
  companyId: string,
  now: Date = new Date()
): Promise<BillingState & { openInvoice: { value: number; dueDate: string; invoiceUrl: string | null } | null }> {
  const sub = await prisma.companySubscription.findUnique({
    where: { companyId },
    include: {
      invoices: { where: { status: { in: ['OVERDUE', 'PENDING'] } }, orderBy: { dueDate: 'asc' } },
    },
  })
  const state = billingState(toBillingInput(sub), todayInSaoPaulo(now), graceDays())
  const current = sub ? currentInvoices(sub) : []
  const open = current.find((i) => i.status === 'OVERDUE') ?? current.find((i) => i.status === 'PENDING')
  return {
    ...state,
    openInvoice: open ? { value: Number(open.value), dueDate: dayOf(open.dueDate), invoiceUrl: open.invoiceUrl } : null,
  }
}

type SummarySub =
  | (NonNullable<Parameters<typeof toBillingInput>[0]> & {
      monthlyValue: { toString(): string } | null
      dueDay: number | null
    })
  | null

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000)
}

/** Linha da listagem do super admin: empresa + situação de cobrança. `invoices` deve trazer ao menos as OVERDUE e PENDING. */
export function toSubscriptionSummary(
  company: { id: string; name: string; cnpj: string; isActive: boolean },
  sub: SummarySub,
  today: string,
  grace: number
) {
  const input = toBillingInput(sub)
  const state = billingState(input, today, grace)
  const pending = (sub ? currentInvoices(sub) : [])
    .filter((i) => i.status === 'PENDING')
    .map((i) => dayOf(i.dueDate))
    .sort()
  return {
    companyId: company.id,
    name: company.name,
    cnpj: company.cnpj,
    isActive: company.isActive,
    monthlyValue: sub?.monthlyValue != null ? Math.round(Number(sub.monthlyValue) * 100) / 100 : null,
    dueDay: sub?.dueDay ?? null,
    situation: state.situation,
    blocked: state.blocked,
    blockReason: state.blockReason,
    blockDate: state.blockDate,
    overdueDays: input.oldestOverdueDueDate ? Math.max(0, daysBetween(input.oldestOverdueDueDate, today)) : 0,
    nextDueDate: pending[0] ?? null,
  }
}

async function requireActiveSubscription(companyId: string) {
  const sub = await prisma.companySubscription.findUnique({ where: { companyId } })
  if (!sub || !sub.asaasSubscriptionId) {
    throw new BillingError(409, 'A empresa não tem assinatura ativa')
  }
  return { ...sub, asaasSubscriptionId: sub.asaasSubscriptionId }
}

type Tx = Omit<typeof prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>

/** Serializa as operações da mesma empresa: uma segunda requisição espera e cai na checagem de assinatura ativa. */
async function withCompanyLock<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${companyId}))`
      return fn(tx)
    },
    { timeout: 30000, maxWait: 10000 }
  )
}

function assertNotActive(sub: { asaasSubscriptionId: string | null; canceledAt: Date | null } | null) {
  if (sub?.asaasSubscriptionId && !sub.canceledAt) {
    throw new BillingError(409, 'A empresa já tem assinatura ativa')
  }
}

export async function createSubscription(
  companyId: string,
  input: { monthlyValue: number; dueDay: number; billingType: 'UNDEFINED' | 'CREDIT_CARD' }
): Promise<void> {
  const company = await prisma.company.findUnique({ where: { id: companyId } })
  if (!company) throw new BillingError(404, 'Empresa não encontrada')

  const asaas = platformAsaas()
  const data = { monthlyValue: input.monthlyValue, dueDay: input.dueDay, billingType: input.billingType }

  // Fase 1 (própria transação): garante a linha e o cliente no Asaas. Como confirma antes da fase 2,
  // o id do cliente sobrevive a uma falha na criação da assinatura e a próxima tentativa o reaproveita.
  const customerId = await withCompanyLock(companyId, async (tx) => {
    assertNotActive(await tx.companySubscription.findUnique({ where: { companyId } }))
    const row = await tx.companySubscription.upsert({
      where: { companyId },
      create: { companyId, ...data },
      update: data,
    })
    if (row.asaasCustomerId) return row.asaasCustomerId
    const customer = await asaas.createCustomer({
      name: company.name,
      cpfCnpj: company.cnpj.replace(/\D/g, ''),
      email: company.email,
      externalReference: companyId,
    })
    await tx.companySubscription.update({ where: { id: row.id }, data: { asaasCustomerId: customer.id } })
    return customer.id
  })

  // Fase 2: cria (ou adota) a assinatura no Asaas e grava o id
  await withCompanyLock(companyId, async (tx) => {
    const row = await tx.companySubscription.findUnique({ where: { companyId } })
    assertNotActive(row)
    if (!row) throw new BillingError(409, 'Assinatura não encontrada')

    // Uma criação anterior pode ter dado certo no Asaas sem gravar aqui: adota em vez de duplicar
    const active = (await asaas.listCustomerSubscriptions(customerId)).find((s) => s.status === 'ACTIVE')
    const subscriptionId =
      active?.id ??
      (
        await asaas.createSubscription({
          customer: customerId,
          billingType: input.billingType,
          value: input.monthlyValue,
          nextDueDate: nextDueDate(input.dueDay, todayInSaoPaulo(new Date())),
          description: `Assinatura Serviço Agora - ${company.name}`,
          externalReference: companyId,
        })
      ).id
    await tx.companySubscription.update({
      where: { id: row.id },
      data: { asaasSubscriptionId: subscriptionId, canceledAt: null },
    })
  })

  try {
    await syncInvoices(companyId)
  } catch (e) {
    // A assinatura já existe no Asaas; as faturas chegam depois pelo webhook ou pela sincronização manual
    console.error('[billing] falha ao sincronizar faturas após criar assinatura', companyId, e instanceof Error ? e.message : e)
  }
}

export async function changeSubscriptionValue(companyId: string, monthlyValue: number): Promise<void> {
  const sub = await requireActiveSubscription(companyId)
  await platformAsaas().updateSubscriptionValue(sub.asaasSubscriptionId, monthlyValue)
  await prisma.companySubscription.update({ where: { id: sub.id }, data: { monthlyValue } })
}

export async function cancelSubscription(companyId: string): Promise<void> {
  const sub = await requireActiveSubscription(companyId)
  await platformAsaas().cancelSubscription(sub.asaasSubscriptionId)
  await prisma.$transaction([
    prisma.companySubscription.update({
      where: { id: sub.id },
      data: { canceledAt: new Date(), asaasSubscriptionId: null },
    }),
    prisma.subscriptionInvoice.updateMany({
      where: { subscriptionId: sub.id, status: 'PENDING' },
      data: { status: 'CANCELED' },
    }),
  ])
}

export async function syncInvoices(companyId: string): Promise<void> {
  const sub = await requireActiveSubscription(companyId)
  const payments = await platformAsaas().listSubscriptionPayments(sub.asaasSubscriptionId)
  const now = new Date()

  for (const payment of payments) {
    const dueDate = new Date(`${payment.dueDate}T00:00:00.000Z`)
    const status = invoiceStatusFromPayment(payment.status)
    const existing = await prisma.subscriptionInvoice.findUnique({
      where: { asaasPaymentId: payment.id },
      select: { id: true, status: true },
    })

    if (!existing) {
      await prisma.subscriptionInvoice.create({
        data: {
          subscriptionId: sub.id,
          asaasPaymentId: payment.id,
          asaasSubscriptionId: sub.asaasSubscriptionId,
          value: payment.value,
          dueDate,
          status,
          paidAt: status === 'PAID' ? now : null,
          invoiceUrl: payment.invoiceUrl ?? null,
        },
      })
      continue
    }

    // Fatura paga não é rebaixada; só o estorno a altera
    const keepPaid = existing.status === 'PAID' && status !== 'REFUNDED'
    await prisma.subscriptionInvoice.update({
      where: { id: existing.id },
      data: {
        asaasSubscriptionId: sub.asaasSubscriptionId,
        value: payment.value,
        dueDate,
        invoiceUrl: payment.invoiceUrl ?? null,
        ...(keepPaid ? {} : { status, paidAt: status === 'PAID' ? now : null }),
      },
    })
  }
}

export async function setManualBlock(companyId: string, blocked: boolean): Promise<void> {
  const manualBlockedAt = blocked ? new Date() : null
  await prisma.companySubscription.upsert({
    where: { companyId },
    create: { companyId, manualBlockedAt },
    update: { manualBlockedAt },
  })
}

export async function grantAccessUntil(companyId: string, date: string | null): Promise<void> {
  const accessGrantedUntil = date ? new Date(`${date}T00:00:00.000Z`) : null
  await prisma.companySubscription.upsert({
    where: { companyId },
    create: { companyId, accessGrantedUntil },
    update: { accessGrantedUntil },
  })
}

/** Chamado quando uma fatura passa a vencida; a Task 7 preenche o corpo (aviso por e-mail). */
export async function onInvoiceOverdue(invoiceId: string): Promise<void> {
  void invoiceId
}
