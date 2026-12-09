import type { InvoiceStatus } from '@prisma/client'
import prisma from '@/lib/prisma'
import { platformAsaas } from '@/lib/asaas/client'
import { AsaasError } from '@/lib/asaas/types'
import { SUBSCRIPTION_CYCLES } from '@/lib/asaas/types'
import type { SubscriptionCycle } from '@/lib/asaas/types'
import { graceDays, nextDueDate, todayInSaoPaulo } from './dates'
import { billingState } from './state'
import type { BillingInput, BillingState } from './state'
import { invoiceStatusFromPayment } from './webhook'
import { sendEmail } from '@/lib/email'
import { billingRecipients, finalWarningEmail, needsFinalWarning, overdueEmail } from './emails'
import type { BillingEmailData } from './emails'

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
): Promise<BillingState & { accessGrantedUntil: string | null; openInvoice: { value: number; dueDate: string; invoiceUrl: string | null } | null }> {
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
    accessGrantedUntil: sub?.accessGrantedUntil ? dayOf(sub.accessGrantedUntil) : null,
    openInvoice: open ? { value: Number(open.value), dueDate: dayOf(open.dueDate), invoiceUrl: open.invoiceUrl } : null,
  }
}

type SummarySub =
  | (NonNullable<Parameters<typeof toBillingInput>[0]> & {
      monthlyValue: { toString(): string } | null
      dueDay: number | null
      cycle: string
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
    hasActiveSubscription: !!sub?.asaasSubscriptionId && sub.canceledAt === null,
    accessGrantedUntil: sub?.accessGrantedUntil ? dayOf(sub.accessGrantedUntil) : null,
    monthlyValue: sub?.monthlyValue != null ? Math.round(Number(sub.monthlyValue) * 100) / 100 : null,
    dueDay: sub?.dueDay ?? null,
    cycle: sub?.cycle ?? null,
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
  input: { monthlyValue: number; dueDay: number; billingType: 'UNDEFINED' | 'CREDIT_CARD'; cycle: SubscriptionCycle }
): Promise<void> {
  const company = await prisma.company.findUnique({ where: { id: companyId } })
  if (!company) throw new BillingError(404, 'Empresa não encontrada')

  const asaas = platformAsaas()
  const data = { monthlyValue: input.monthlyValue, dueDay: input.dueDay, billingType: input.billingType, cycle: input.cycle }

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
    const active = (await asaas.listCustomerSubscriptions(customerId)).find((s) => s.status === 'ACTIVE' && !s.deleted)
    const subscriptionId =
      active?.id ??
      (
        await asaas.createSubscription({
          customer: customerId,
          billingType: input.billingType,
          cycle: input.cycle,
          value: input.monthlyValue,
          nextDueDate: nextDueDate(input.dueDay, todayInSaoPaulo(new Date())),
          description: `Assinatura Serviço Agora - ${company.name}`,
          externalReference: companyId,
        })
      ).id
    // Ao adotar, grava o valor e o ciclo que o Asaas de fato cobra (podem diferir do pedido)
    const adopted = active
      ? {
          monthlyValue: active.value,
          ...(SUBSCRIPTION_CYCLES.includes(active.cycle as SubscriptionCycle) ? { cycle: active.cycle } : {}),
        }
      : {}
    await tx.companySubscription.update({
      where: { id: row.id },
      data: { asaasSubscriptionId: subscriptionId, canceledAt: null, ...adopted },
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
  try {
    await platformAsaas().cancelSubscription(sub.asaasSubscriptionId)
  } catch (e) {
    // 404: já removida no painel do Asaas (ou um cancelamento anterior deu certo lá e falhou aqui)
    if (!(e instanceof AsaasError && e.status === 404)) throw e
  }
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

type EmailCompany = { name: string; email: string; users: { email: string; isActive: boolean }[] }

const emailCompanySelect = {
  name: true,
  email: true,
  users: { where: { role: 'COMPANY_ADMIN' as const }, select: { email: true, isActive: true } },
}

async function sendBillingEmail(
  company: EmailCompany,
  invoice: { value: { toString(): string }; dueDate: Date; invoiceUrl: string | null },
  blockDate: string,
  build: (d: BillingEmailData) => { subject: string; html: string }
): Promise<void> {
  const to = billingRecipients(company, company.users)
  if (to.length === 0) throw new Error('Empresa sem destinatários de e-mail')
  const { subject, html } = build({
    companyName: company.name,
    value: Number(invoice.value),
    dueDate: dayOf(invoice.dueDate),
    blockDate,
    invoiceUrl: invoice.invoiceUrl,
  })
  await sendEmail({ to: to.join(', '), subject, html })
}

/** Chamado quando uma fatura passa a vencida: avisa a empresa uma única vez. Se o envio falhar, não marca e propaga o erro. */
export async function onInvoiceOverdue(invoiceId: string, now: Date = new Date()): Promise<void> {
  const invoice = await prisma.subscriptionInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      subscription: {
        include: {
          company: { select: emailCompanySelect },
          invoices: { where: { status: 'OVERDUE' }, orderBy: { dueDate: 'asc' } },
        },
      },
    },
  })
  if (!invoice || invoice.status !== 'OVERDUE' || invoice.overdueEmailSentAt) return
  const sub = invoice.subscription
  if (sub.canceledAt || !sub.asaasSubscriptionId || sub.manualBlockedAt) return
  if (invoice.asaasSubscriptionId !== sub.asaasSubscriptionId) return

  const state = billingState(toBillingInput(sub), todayInSaoPaulo(now), graceDays())
  if (!state.blockDate) return
  // Já bloqueada, ou data de bloqueio no passado (liberação temporária ativa): "será bloqueado em" não faria sentido
  if (state.blocked || state.blockDate <= todayInSaoPaulo(now)) return

  await sendBillingEmail(sub.company, invoice, state.blockDate, overdueEmail)
  await prisma.subscriptionInvoice.update({ where: { id: invoice.id }, data: { overdueEmailSentAt: new Date() } })
}

/** Rotina diária: avisa as empresas a 2 dias do bloqueio por atraso. Um e-mail por empresa. */
export async function sendFinalWarnings(now: Date = new Date()): Promise<{ sent: number }> {
  const today = todayInSaoPaulo(now)
  const subs = await prisma.companySubscription.findMany({
    where: {
      asaasSubscriptionId: { not: null },
      canceledAt: null,
      manualBlockedAt: null,
      invoices: { some: { status: 'OVERDUE', finalWarningSentAt: null } },
    },
    include: {
      company: { select: emailCompanySelect },
      invoices: { where: { status: 'OVERDUE' }, orderBy: { dueDate: 'asc' } },
    },
  })

  let sent = 0
  for (const sub of subs) {
    try {
      const state = billingState(toBillingInput(sub), today, graceDays())
      if (state.blocked || !state.blockDate || !needsFinalWarning(state.blockDate, today)) continue
      // Liberação manual válida adia o bloqueio: não há o que avisar
      if (sub.accessGrantedUntil && dayOf(sub.accessGrantedUntil) >= today) continue
      const driver = currentInvoices(sub)[0] // a mais antiga (já ordenadas por vencimento)
      if (!driver || driver.finalWarningSentAt) continue

      await sendBillingEmail(sub.company, driver, state.blockDate, finalWarningEmail)
      await prisma.subscriptionInvoice.update({ where: { id: driver.id }, data: { finalWarningSentAt: new Date() } })
      sent++
    } catch (e) {
      console.error('[billing] falha ao enviar aviso final', sub.companyId, e instanceof Error ? e.message : e)
    }
  }
  return { sent }
}
