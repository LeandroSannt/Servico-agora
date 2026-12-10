import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { companySchema } from '@/lib/validations'
import { requireRoles } from '@/lib/auth-utils'
import { InvalidLogoError } from '@/lib/company-logo'
import { logoUpdateData, toPublicCompany } from '@/lib/company-logo-data'
import { graceDays, todayInSaoPaulo } from '@/lib/billing/dates'
import { gatewayStatus, type WebhookState } from '@/lib/payments/gateway'
import { companyBilling, companyBillingInclude, isBillingSituation } from '@/lib/billing/company-billing'

// GET /api/companies - Listar empresas
// SUPER_ADMIN vê todas; COMPANY_ADMIN vê só a própria (para os selects de empresa dos formulários)
// Para o SUPER_ADMIN, cada empresa traz `billing` (situação da assinatura); `billingStatus` filtra por ela.
export async function GET(request: NextRequest) {
  try {
    const { user, error } = await requireRoles(['SUPER_ADMIN', 'COMPANY_ADMIN'])
    if (error) return error

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '10')
    const billingStatus = searchParams.get('billingStatus')
    const isSuperAdmin = user!.role === 'SUPER_ADMIN'

    if (billingStatus && !isBillingSituation(billingStatus)) {
      return NextResponse.json({ error: 'Situação de assinatura inválida' }, { status: 400 })
    }

    const where: Record<string, unknown> = {}

    if (user!.role !== 'SUPER_ADMIN') {
      if (!user!.companyId) {
        return NextResponse.json({
          data: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        })
      }
      where.id = user!.companyId
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { cnpj: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (isSuperAdmin) {
      const include = { _count: { select: { stores: true, users: true } }, ...companyBillingInclude, paymentGateway: true }
      const today = todayInSaoPaulo(new Date())
      const grace = graceDays()
      const toRow = <C extends Parameters<typeof companyBilling>[0] & Parameters<typeof toPublicCompany>[0] & { subscription: Parameters<typeof companyBilling>[1]; paymentGateway: Parameters<typeof gatewayStatus>[0] & { webhookState: string | null } | null }>(c: C) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { subscription, paymentGateway, ...company } = c
        return {
          ...toPublicCompany(company),
          billing: companyBilling(c, c.subscription, today, grace),
          // Estado gravado, sem chamar o Asaas (nada da chave sai daqui)
          gateway: { status: gatewayStatus(paymentGateway), webhookState: (paymentGateway?.webhookState as WebhookState | null) ?? null },
        }
      }

      // A situação é calculada em memória: com filtro, filtra e pagina depois do cálculo
      if (billingStatus) {
        const all = (await prisma.company.findMany({ where, include, orderBy: { createdAt: 'desc' } }))
          .map(toRow)
          .filter((c) => c.billing.situation === billingStatus)
        return NextResponse.json({
          data: all.slice((page - 1) * limit, page * limit),
          pagination: { page, limit, total: all.length, totalPages: Math.ceil(all.length / limit) },
        })
      }

      const [companies, total] = await Promise.all([
        prisma.company.findMany({ where, include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
        prisma.company.count({ where }),
      ])
      return NextResponse.json({
        data: companies.map(toRow),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    }

    const [companies, total] = await Promise.all([
      prisma.company.findMany({
        where,
        include: {
          _count: {
            select: { stores: true, users: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.company.count({ where }),
    ])

    return NextResponse.json({
      data: companies.map(toPublicCompany),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('Erro ao listar empresas:', error)
    return NextResponse.json(
      { error: 'Erro ao listar empresas' },
      { status: 500 }
    )
  }
}

// POST /api/companies - Criar empresa
export async function POST(request: NextRequest) {
  try {
    const { error } = await requireRoles(['SUPER_ADMIN'])
    if (error) return error

    const body = await request.json()
    const { logo, ...validatedData } = companySchema.parse(body)

    const existingCompany = await prisma.company.findFirst({
      where: {
        OR: [
          { cnpj: validatedData.cnpj },
          { email: validatedData.email },
        ],
      },
    })

    if (existingCompany) {
      return NextResponse.json(
        { error: 'Já existe uma empresa com este CNPJ ou email' },
        { status: 400 }
      )
    }

    const company = await prisma.company.create({
      data: {
        ...validatedData,
        ...logoUpdateData(logo),
      },
    })

    return NextResponse.json(toPublicCompany(company), { status: 201 })
  } catch (error) {
    console.error('Erro ao criar empresa:', error)
    if (error instanceof InvalidLogoError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (error instanceof Error && error.name === 'ZodError') {
      const issues = (error as { issues?: { path: (string | number)[]; message: string }[] }).issues
      const logoIssue = issues?.find((i) => i.path[0] === 'logo')
      return NextResponse.json(
        { error: logoIssue?.message ?? 'Dados inválidos', details: error },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: 'Erro ao criar empresa' },
      { status: 500 }
    )
  }
}
