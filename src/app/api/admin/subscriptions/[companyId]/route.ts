import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireRoles } from '@/lib/auth-utils'
import { AsaasError } from '@/lib/asaas/types'
import { graceDays, todayInSaoPaulo } from '@/lib/billing/dates'
import {
  BillingError,
  cancelSubscription,
  changeSubscriptionValue,
  createSubscription,
  grantAccessUntil,
  setManualBlock,
  syncInvoices,
  toSubscriptionSummary,
} from '@/lib/billing/service'
import { createSubscriptionSchema, subscriptionActionSchema } from '@/lib/validations'

type Ctx = { params: Promise<{ companyId: string }> }

function handleError(error: unknown, fallback: string) {
  if (error instanceof AsaasError) {
    return NextResponse.json({ error: 'Erro no Asaas', details: error.messages }, { status: 502 })
  }
  if (error instanceof BillingError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  if (error instanceof Error && error.name === 'ZodError') {
    return NextResponse.json(
      { error: 'Dados inválidos', details: (error as { issues?: unknown }).issues },
      { status: 400 }
    )
  }
  console.error(`${fallback}:`, error)
  return NextResponse.json({ error: fallback }, { status: 500 })
}

async function loadDetail(companyId: string) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      subscription: {
        include: { invoices: { orderBy: { dueDate: 'desc' } } },
      },
    },
  })
  if (!company) return null
  const sub = company.subscription
  return {
    ...toSubscriptionSummary(company, sub, todayInSaoPaulo(new Date()), graceDays()),
    invoices: (sub?.invoices ?? []).map((i) => ({
      id: i.id,
      value: Math.round(Number(i.value) * 100) / 100,
      dueDate: i.dueDate.toISOString().slice(0, 10),
      status: i.status,
      paidAt: i.paidAt,
      invoiceUrl: i.invoiceUrl,
    })),
  }
}

async function detailResponse(companyId: string, status = 200) {
  const detail = await loadDetail(companyId)
  if (!detail) return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 404 })
  return NextResponse.json(detail, { status })
}

// GET /api/admin/subscriptions/[companyId] - Situação e faturas da empresa
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error
    const { companyId } = await params
    return await detailResponse(companyId)
  } catch (error) {
    return handleError(error, 'Erro ao buscar assinatura')
  }
}

// POST /api/admin/subscriptions/[companyId] - Criar assinatura
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error
    const { companyId } = await params

    const input = createSubscriptionSchema.parse(await request.json())
    await createSubscription(companyId, input)
    return await detailResponse(companyId, 201)
  } catch (error) {
    return handleError(error, 'Erro ao criar assinatura')
  }
}

// PATCH /api/admin/subscriptions/[companyId] - changeValue | block | unblock | grant | revokeGrant | sync
export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error
    const { companyId } = await params

    const body = subscriptionActionSchema.parse(await request.json())
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } })
    if (!company) return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 404 })

    switch (body.action) {
      case 'changeValue':
        await changeSubscriptionValue(companyId, body.monthlyValue)
        break
      case 'block':
        await setManualBlock(companyId, true)
        break
      case 'unblock':
        await setManualBlock(companyId, false)
        break
      case 'grant':
        await grantAccessUntil(companyId, body.until)
        break
      case 'revokeGrant':
        await grantAccessUntil(companyId, null)
        break
      case 'sync':
        await syncInvoices(companyId)
        break
    }
    return await detailResponse(companyId)
  } catch (error) {
    return handleError(error, 'Erro ao atualizar assinatura')
  }
}

// DELETE /api/admin/subscriptions/[companyId] - Cancelar assinatura
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error
    const { companyId } = await params
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } })
    if (!company) return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 404 })

    await cancelSubscription(companyId)
    return await detailResponse(companyId)
  } catch (error) {
    return handleError(error, 'Erro ao cancelar assinatura')
  }
}
