import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import type { AsaasWebhookPayload } from '@/lib/asaas/types'
import { invoiceChange, invoiceStatusFromPayment, isValidWebhookToken } from '@/lib/billing/webhook'
import { onInvoiceOverdue } from '@/lib/billing/service'

export async function POST(request: NextRequest) {
  if (!isValidWebhookToken(request.headers.get('asaas-access-token'), process.env.ASAAS_WEBHOOK_TOKEN)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  let payload: AsaasWebhookPayload
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ ignored: true })
  }

  const payment = payload?.payment
  if (
    !payload?.id ||
    !payload.event ||
    !payment?.subscription ||
    typeof payment.dueDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(payment.dueDate)
  ) {
    return NextResponse.json({ ignored: true })
  }

  try {
    let subscription = await prisma.companySubscription.findUnique({
      where: { asaasSubscriptionId: payment.subscription },
      select: { id: true },
    })
    if (!subscription) {
      // Assinatura já cancelada: cobranças antigas ainda atualizam o histórico (sem efeito no bloqueio)
      const known = await prisma.subscriptionInvoice.findUnique({
        where: { asaasPaymentId: payment.id },
        select: { subscriptionId: true },
      })
      if (!known) return NextResponse.json({ ignored: true })
      subscription = { id: known.subscriptionId }
    }

    const now = new Date()
    const result = await prisma.$transaction(async (tx) => {
      // createMany + skipDuplicates: um INSERT que falha abortaria a transação no Postgres
      const created = await tx.asaasWebhookEvent.createMany({
        data: [{ id: payload.id, scope: 'platform', event: payload.event }],
        skipDuplicates: true,
      })
      if (created.count === 0) return { duplicate: true as const }

      const existing = await tx.subscriptionInvoice.findUnique({
        where: { asaasPaymentId: payment.id },
        select: { id: true, status: true },
      })
      const change = invoiceChange(payload.event, payment, existing?.status ?? null, now)
      const dueDate = new Date(`${payment.dueDate}T00:00:00.000Z`)

      if (existing) {
        const invoice = await tx.subscriptionInvoice.update({
          where: { id: existing.id },
          data: {
            ...(change || payload.event === 'PAYMENT_UPDATED'
              ? { asaasSubscriptionId: payment.subscription, value: payment.value, dueDate, invoiceUrl: payment.invoiceUrl ?? null }
              : {}),
            ...(change ? { status: change.status, paidAt: change.paidAt } : {}),
          },
          select: { id: true, status: true },
        })
        return { duplicate: false as const, invoice, becameOverdue: change?.status === 'OVERDUE' && existing.status !== 'OVERDUE' }
      }

      const status = change?.status ?? invoiceStatusFromPayment(payment.status)
      const invoice = await tx.subscriptionInvoice.create({
        data: {
          subscriptionId: subscription.id,
          asaasPaymentId: payment.id,
          asaasSubscriptionId: payment.subscription,
          value: payment.value,
          dueDate,
          status,
          paidAt: change?.paidAt ?? (status === 'PAID' ? now : null),
          invoiceUrl: payment.invoiceUrl ?? null,
        },
        select: { id: true, status: true },
      })
      return { duplicate: false as const, invoice, becameOverdue: status === 'OVERDUE' }
    })

    if (result.duplicate) return NextResponse.json({ duplicate: true })

    if (result.becameOverdue) {
      try {
        await onInvoiceOverdue(result.invoice.id)
      } catch (e) {
        console.error('[asaas-webhook] falha ao avisar fatura vencida', payment.id, e instanceof Error ? e.message : e)
      }
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[asaas-webhook] erro', payload.event, payment.id, e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
