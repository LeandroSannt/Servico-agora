import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import type { AsaasWebhookPayload } from '@/lib/asaas/types'
import { isValidWebhookToken } from '@/lib/billing/webhook'
import { companyWebhookToken } from '@/lib/payments/gateway'
import { reconcileOrderPayment } from '@/lib/payments/reconcile'

// Webhook do Asaas de cada empresa (cobranças das OS). Não confere se o gateway está ligado:
// cobranças abertas continuam sendo conciliadas.
export async function POST(request: NextRequest, { params }: { params: { companyId: string } }) {
  const { companyId } = params
  const expected = await companyWebhookToken(companyId).catch(() => null)
  if (!isValidWebhookToken(request.headers.get('asaas-access-token'), expected ?? undefined)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  let payload: AsaasWebhookPayload
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ ignored: true })
  }
  if (!payload?.id || !payload.event || !payload.payment?.id) {
    return NextResponse.json({ ignored: true })
  }

  const eventId = `${companyId}:${payload.id}`
  try {
    await prisma.asaasWebhookEvent.create({ data: { id: eventId, scope: companyId, event: payload.event } })
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === 'P2002') return NextResponse.json({ duplicate: true })
    console.error('[asaas-webhook-empresa] erro ao registrar evento', payload.event, e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }

  try {
    const result = await reconcileOrderPayment(companyId, payload.event, payload.payment)
    return NextResponse.json(result === 'ignorado' ? { ignored: true } : { ok: true })
  } catch (e) {
    console.error('[asaas-webhook-empresa] erro', payload.event, payload.payment.id, e instanceof Error ? e.message : e)
    // Libera o evento para o reenvio do Asaas ser processado
    await prisma.asaasWebhookEvent.deleteMany({ where: { id: eventId } }).catch(() => {})
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
