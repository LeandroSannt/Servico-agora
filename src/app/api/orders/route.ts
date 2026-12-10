import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { serviceOrderSchema } from '@/lib/validations'
import { generateOrderNumber } from '@/lib/utils'
import { orderDateFromInput } from '@/lib/order-date'
import { requireAuth, getCompanyFilter } from '@/lib/auth-utils'
import { sendOrderStatusWhatsApp } from '@/lib/whatsapp'
import { parseStatusFilter } from '@/lib/orders/status-filter'
import { canSellPackages, loadSellablePackages, createPackageSales, saleLines, packageSaleErrorResponse } from '@/lib/packages/order-sales'
import { createOrderItemsWithPackages, computeOrderTotal } from '@/lib/packages/consume'
import { orderServicesInclude, orderProductsInclude, displayServiceName, chargedPrice } from '@/lib/packages/order-include'
import { canSeeValues } from '@/lib/values-visibility'
import { packageUsageInputError, packageErrorResponse, ORDER_TRANSACTION_OPTIONS } from '@/lib/packages/order-request'
import { lockAndValidateOrderEquipments } from '@/lib/equipments/lock'
import { equipmentErrorResponse } from '@/lib/equipments/errors'
import { orderTotalFor } from '@/lib/vip'
import { createOrderProducts, ProductAccessError } from '@/lib/products/order-products'
import { pagedSegments } from '@/lib/orders/pickup'
import { orderSearchWhere } from '@/lib/orders/search'

// GET /api/orders - Listar ordens de serviço
export async function GET(request: NextRequest) {
  try {
    const { user, error } = await requireAuth()
    if (error) return error

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const storeId = searchParams.get('storeId')
    const clientId = searchParams.get('clientId')
    const search = searchParams.get('search')
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '10')

    // Construir filtro baseado no role do usuário
    const where: Record<string, unknown> = {}

    // Filtrar por company para todos os usuários (exceto SUPER_ADMIN que vê tudo)
    if (user!.role !== 'SUPER_ADMIN') {
      const companyFilter = getCompanyFilter(user!)
      if (companyFilter.companyId) {
        where.store = { companyId: companyFilter.companyId }
      }
    }

    const statuses = parseStatusFilter(status)
    if (statuses) {
      where.status = { in: statuses }
    }

    // Filtro de empresa: só o SUPER_ADMIN (os demais já ficam na própria empresa)
    const companyId = searchParams.get('companyId')
    if (companyId && user!.role === 'SUPER_ADMIN') {
      where.store = { companyId }
    }

    // Loja específica: combinada com o filtro de empresa acima (não o substitui)
    if (storeId) {
      where.storeId = storeId
    }

    if (clientId) {
      where.clientId = clientId
    }

    const searchWhere = orderSearchWhere(search)
    if (searchWhere) {
      where.OR = searchWhere.OR
    }

    // Filtro por período
    if (startDate || endDate) {
      where.createdAt = {}
      if (startDate) {
        (where.createdAt as Record<string, Date>).gte = new Date(startDate)
      }
      if (endDate) {
        // Adicionar 1 dia para incluir o dia final completo
        const end = new Date(endDate)
        end.setDate(end.getDate() + 1)
        ;(where.createdAt as Record<string, Date>).lt = end
      }
    }

    const include = {
      client: {
        select: { id: true, name: true, phone: true, email: true },
      },
      createdBy: {
        select: { id: true, name: true },
      },
      store: {
        select: { id: true, name: true },
      },
      services: orderServicesInclude,
      products: orderProductsInclude,
    } satisfies Prisma.ServiceOrderInclude

    // Tela de OS: não pagas pela retirada mais próxima (sem previsão no fim), depois as pagas.
    // Duas consultas emendadas reaproveitam o mesmo filtro; o id desempata para a paginação ser estável.
    if (searchParams.get('sort') === 'pickup') {
      const notPaidWhere: Prisma.ServiceOrderWhereInput = { AND: [where as Prisma.ServiceOrderWhereInput, { status: { not: 'PAID' } }] }
      const paidWhere: Prisma.ServiceOrderWhereInput = { AND: [where as Prisma.ServiceOrderWhereInput, { status: 'PAID' }] }
      const [notPaidCount, paidCount] = await Promise.all([
        prisma.serviceOrder.count({ where: notPaidWhere }),
        prisma.serviceOrder.count({ where: paidWhere }),
      ])
      const seg = pagedSegments(page, limit, notPaidCount)
      const [notPaid, paid] = await Promise.all([
        seg.first.take > 0
          ? prisma.serviceOrder.findMany({
              where: notPaidWhere,
              include,
              orderBy: [{ pickupAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }],
              skip: seg.first.skip,
              take: seg.first.take,
            })
          : [],
        seg.second.take > 0
          ? prisma.serviceOrder.findMany({
              where: paidWhere,
              include,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              skip: seg.second.skip,
              take: seg.second.take,
            })
          : [],
      ])
      const total = notPaidCount + paidCount
      return NextResponse.json({
        data: [...notPaid, ...paid],
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      })
    }

    const [orders, total] = await Promise.all([
      prisma.serviceOrder.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.serviceOrder.count({ where }),
    ])

    return NextResponse.json({
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('Erro ao listar ordens:', error)
    return NextResponse.json(
      { error: 'Erro ao listar ordens de serviço', details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    )
  }
}

// POST /api/orders - Criar nova ordem de serviço
export async function POST(request: NextRequest) {
  try {
    const { user, error } = await requireAuth()
    if (error) return error

    const body = await request.json()
    const validatedData = serviceOrderSchema.parse(body)

    const usageError = packageUsageInputError(validatedData.services)
    if (usageError) return NextResponse.json({ error: usageError }, { status: 400 })

    if (!validatedData.pickupAt) {
      return NextResponse.json({ error: 'Informe a previsão de retirada' }, { status: 400 })
    }
    const pickupAt = new Date(validatedData.pickupAt)

    // Verificar se a loja existe e se o usuário tem permissão
    const store = await prisma.store.findUnique({
      where: { id: validatedData.storeId },
    })

    if (!store) {
      return NextResponse.json(
        { error: 'Loja não encontrada' },
        { status: 404 }
      )
    }

    // Verificar permissão
    if (user!.role === 'COMPANY_ADMIN' && store.companyId !== user!.companyId) {
      return NextResponse.json(
        { error: 'Você não tem permissão para criar ordens nesta loja' },
        { status: 403 }
      )
    }

    if (['MANAGER', 'EMPLOYEE'].includes(user!.role) && user!.storeId !== validatedData.storeId) {
      return NextResponse.json(
        { error: 'Você só pode criar ordens na sua própria loja' },
        { status: 403 }
      )
    }

    // Verificar se cliente existe
    const client = await prisma.client.findUnique({
      where: { id: validatedData.clientId },
    })

    if (!client) {
      return NextResponse.json(
        { error: 'Cliente não encontrado' },
        { status: 404 }
      )
    }

    // Clientes são compartilhados pelas lojas da empresa: o de outra empresa não pode ter OS aqui
    const clientStore = await prisma.store.findUnique({ where: { id: client.storeId }, select: { companyId: true } })
    if (clientStore?.companyId !== store.companyId) {
      return NextResponse.json(
        { error: 'Cliente não pertence à empresa da loja' },
        { status: 400 }
      )
    }

    // Pacotes vendidos na OS: só quem vende pacote; preço e loja conferidos no banco
    const addPackageIds = validatedData.packageSales?.addPackageIds ?? []
    if (addPackageIds.length > 0 && !canSellPackages(user!.role)) {
      return NextResponse.json({ error: 'Você não tem permissão para vender pacotes' }, { status: 403 })
    }
    const packagesToSell = await loadSellablePackages(store.companyId, addPackageIds)

    // Gerar número da ordem
    const orderNumber = generateOrderNumber()

    // Calcular total (cliente VIP não paga: total zerado e snapshot na OS)
    const isVipOrder = client.isVip
    // Desconto só por quem vê valores (o Funcionário não tem o campo)
    const discountPercent = canSeeValues(user!.role) ? (validatedData.discountPercent ?? 0) : 0
    const totalAmount = orderTotalFor(
      computeOrderTotal(
        validatedData.services,
        [...validatedData.products, ...saleLines(packagesToSell.map((p) => p.price))],
        discountPercent
      ),
      isVipOrder
    )

    // Criar ordem e itens (com consumo de pacote) em uma transação.
    // A OS é relida dentro da transação: um erro nessa leitura não deixa um 500 após o commit.
    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.serviceOrder.create({
        data: {
          orderNumber,
          description: validatedData.description,
          storeId: validatedData.storeId,
          clientId: validatedData.clientId,
          createdById: user!.id, // Usa o usuário autenticado
          totalAmount,
          discountPercent,
          isVipOrder,
          pickupAt,
          ...(validatedData.createdAt && { createdAt: orderDateFromInput(validatedData.createdAt) }),
        },
        select: { id: true },
      })
      await lockAndValidateOrderEquipments(tx, {
        clientId: validatedData.clientId,
        items: [...validatedData.services, ...validatedData.products],
      })
      // Antes dos itens: o pacote vendido já tem saldo para ser usado nesta mesma OS
      await createPackageSales(tx, {
        orderId: created.id,
        clientId: validatedData.clientId,
        sellerId: user!.id,
        packages: packagesToSell,
      })
      await createOrderItemsWithPackages(tx, {
        orderId: created.id,
        clientId: validatedData.clientId,
        items: validatedData.services,
      })
      await createOrderProducts(tx, {
        orderId: created.id,
        storeId: store.id,
        companyId: store.companyId,
        products: validatedData.products,
      })
      return tx.serviceOrder.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          client: true,
          createdBy: { select: { id: true, name: true } },
          store: { include: { company: true } },
          services: orderServicesInclude,
          products: orderProductsInclude,
        },
      })
    }, ORDER_TRANSACTION_OPTIONS)

    // Enviar notificação WhatsApp para status RECEIVED (nova OS criada)
    try {
      await sendOrderStatusWhatsApp({
        clientName: order.client.name,
        clientPhone: order.client.phone,
        orderNumber: order.orderNumber,
        storeName: order.store.name,
        companyName: order.store.company.name,
        companyId: order.store.company.id,
        status: 'RECEIVED',
        services: order.services.map((s) => ({
          name: displayServiceName(s),
          price: chargedPrice(s),
          quantity: s.quantity,
        })),
        totalAmount: Number(order.totalAmount),
      })
      console.log('[WhatsApp] Notificação RECEIVED enviada para:', order.client.phone)
    } catch (whatsappError) {
      console.error('[WhatsApp] Erro ao enviar notificação RECEIVED:', whatsappError)
      // Não falha a criação da OS se o WhatsApp falhar
    }

    // Salvar serviços novos globalmente se solicitado
    for (const service of validatedData.services) {
      const serviceId = service.serviceId?.trim()
      const isNewService = !serviceId
      const shouldSaveGlobally = service.saveGlobally === true && isNewService && service.isExisting !== true
      if (shouldSaveGlobally) {
        try {
          await prisma.service.create({
            data: {
              name: service.serviceName,
              description: service.description || null,
              price: service.price,
              storeId: validatedData.storeId,
            },
          })
          console.log(`Serviço "${service.serviceName}" salvo globalmente`)
        } catch (serviceError) {
          console.error('Erro ao salvar serviço globalmente:', serviceError)
          // Não falha a criação da OS se o serviço não for salvo
        }
      }
    }

    return NextResponse.json(order, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar ordem:', error)
    const mapped = packageErrorResponse(error) ?? equipmentErrorResponse(error) ?? packageSaleErrorResponse(error)
    if (mapped) return mapped
    if (error instanceof ProductAccessError) return NextResponse.json({ error: error.message }, { status: 400 })
    if (error instanceof Error && error.name === 'ZodError') {
      return NextResponse.json(
        { error: 'Dados inválidos', details: error },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: 'Erro ao criar ordem de serviço' },
      { status: 500 }
    )
  }
}
