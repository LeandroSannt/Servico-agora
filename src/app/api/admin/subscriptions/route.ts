import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireRoles } from '@/lib/auth-utils'
import { graceDays, todayInSaoPaulo } from '@/lib/billing/dates'
import { toSubscriptionSummary } from '@/lib/billing/service'
import type { BillingSituation } from '@/lib/billing/state'

const SITUATIONS: BillingSituation[] = ['SEM_ASSINATURA', 'EM_DIA', 'ATRASADA', 'BLOQUEADA', 'CANCELADA']

// GET /api/admin/subscriptions - Assinaturas de todas as empresas (filtros: status, search)
export async function GET(request: NextRequest) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')
    const status = searchParams.get('status')
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1)
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '10') || 10)

    if (status && !SITUATIONS.includes(status as BillingSituation)) {
      return NextResponse.json({ error: 'Status inválido' }, { status: 400 })
    }

    const where: Record<string, unknown> = {}
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { cnpj: { contains: search, mode: 'insensitive' } },
      ]
    }

    const companies = await prisma.company.findMany({
      where,
      include: {
        subscription: {
          include: { invoices: { where: { status: { in: ['OVERDUE', 'PENDING'] } } } },
        },
      },
      orderBy: { name: 'asc' },
    })

    // A situação é calculada em memória, então o filtro e a paginação também
    const today = todayInSaoPaulo(new Date())
    const grace = graceDays()
    const all = companies
      .map((c) => toSubscriptionSummary(c, c.subscription, today, grace))
      .filter((s) => !status || s.situation === status)

    const total = all.length
    return NextResponse.json({
      data: all.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch (error) {
    console.error('Erro ao listar assinaturas:', error)
    return NextResponse.json({ error: 'Erro ao listar assinaturas' }, { status: 500 })
  }
}
