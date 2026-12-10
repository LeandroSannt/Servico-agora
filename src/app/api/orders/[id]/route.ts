import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { updateOrderStatusSchema, serviceOrderSchema } from '@/lib/validations'
import { sendOrderFinishedEmail } from '@/lib/email/send-email'
import { sendOrderStatusWhatsApp, sendOrderPaidWhatsApp } from '@/lib/whatsapp'
import { requireOrderAccess } from '@/lib/orders/access'
import { companyLogoUrl } from '@/lib/company-logo'
import { orderDateFromInput } from '@/lib/order-date'
import { createOrderItemsWithPackages, computeOrderTotal } from '@/lib/packages/consume'
import {
  canSellPackages,
  loadSellablePackages,
  createPackageSales,
  cancelPackageSales,
  saleLines,
  packageSaleErrorResponse,
} from '@/lib/packages/order-sales'
import { orderServicesInclude, orderProductsInclude, displayServiceName, chargedPrice } from '@/lib/packages/order-include'
import { canSeeValues } from '@/lib/values-visibility'
import { packageUsageInputError, packageErrorResponse, ORDER_TRANSACTION_OPTIONS } from '@/lib/packages/order-request'
import { lockAndValidateOrderEquipments } from '@/lib/equipments/lock'
import { equipmentErrorResponse } from '@/lib/equipments/errors'
import { orderTotalFor } from '@/lib/vip'
import { createOrderProducts, ProductAccessError } from '@/lib/products/order-products'
import { loadOrderEquipmentKm, syncOrderMaintenance } from '@/lib/strava/order-maintenance'

const isDone = (status: string) => status === 'FINISHED' || status === 'PAID'

// GET /api/orders/[id] - Buscar ordem por ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    // Login + OS de uma loja da empresa do usuário (outra empresa responde 404)
    const access = await requireOrderAccess(id)
    if (access.error) return access.error

    const order = await prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        client: true,
        createdBy: {
          select: { id: true, name: true, email: true },
        },
        store: {
          include: {
            company: {
              select: { id: true, name: true, primaryColor: true, logoUrl: true, logoMimeType: true, logoUpdatedAt: true },
            },
          },
        },
        services: {
          ...orderServicesInclude,
          include: { ...orderServicesInclude.include, service: true },
        },
        products: orderProductsInclude,
      },
    })

    if (!order) {
      return NextResponse.json(
        { error: 'Ordem de serviço não encontrada' },
        { status: 404 }
      )
    }

    const { company } = order.store
    return NextResponse.json({
      ...order,
      store: {
        ...order.store,
        company: {
          id: company.id,
          name: company.name,
          primaryColor: company.primaryColor,
          logoUrl: companyLogoUrl(company),
        },
      },
    })
  } catch (error) {
    console.error('Erro ao buscar ordem:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar ordem de serviço' },
      { status: 500 }
    )
  }
}

// PATCH /api/orders/[id] - Atualizar status da ordem
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    // Login + OS de uma loja da empresa do usuário (outra empresa responde 404)
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    const body = await request.json()
    console.log('[API Orders PATCH] Body recebido:', body)
    const { status, pausedReason, equipmentKm, recommendations } = updateOrderStatusSchema.parse(body)
    console.log('[API Orders PATCH] Status:', status, 'PausedReason:', pausedReason)

    const existingOrder = await prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        client: true,
        store: {
          include: {
            company: true,
          },
        },
        services: orderServicesInclude,
      },
    })

    if (!existingOrder) {
      return NextResponse.json(
        { error: 'Ordem de serviço não encontrada' },
        { status: 404 }
      )
    }

    const updateData: Record<string, unknown> = { status }

    // Data da última troca de status (mostrada na listagem); reenviar o mesmo status não a altera
    if (status !== existingOrder.status) {
      updateData.statusChangedAt = new Date()
    }

    // Se está finalizando, adicionar data de conclusão
    if (status === 'FINISHED' && existingOrder.status !== 'FINISHED') {
      updateData.finishedAt = new Date()
    }

    // Se está marcando como pago, adicionar data de pagamento
    if (status === 'PAID' && existingOrder.status !== 'PAID') {
      updateData.paidAt = new Date()
      // Se não tinha finishedAt, também marca como finalizado
      if (!existingOrder.finishedAt) {
        updateData.finishedAt = new Date()
      }
    }

    // Se está pausado, salvar o motivo
    if (status === 'PAUSED') {
      updateData.pausedReason = pausedReason || null
    } else {
      // Limpar o motivo se não está mais pausado
      updateData.pausedReason = null
    }

    // Ao concluir a OS: grava o km de cada bike e zera os componentes que os serviços renovam.
    // O km confirmado no balcão vale sobre o do Strava; a busca fica fora da transação.
    const isCompleting = isDone(status) && !isDone(existingOrder.status)
    const kmByEquipment: Record<string, number> = {}
    if (isCompleting) {
      for (const e of await loadOrderEquipmentKm(id)) {
        if (e.suggestedKm !== null) kmByEquipment[e.id] = e.suggestedKm
      }
      Object.assign(kmByEquipment, equipmentKm)
    }

    const order = await prisma.$transaction(async (tx) => {
      const updated = await tx.serviceOrder.update({
        where: { id },
        data: updateData,
        include: {
          client: true,
          createdBy: {
            select: { id: true, name: true },
          },
          store: {
            include: {
              company: true,
            },
          },
          services: orderServicesInclude,
          products: orderProductsInclude,
        },
      })
      if (isCompleting) await syncOrderMaintenance(tx, id, kmByEquipment, recommendations)
      return updated
    })

    // Enviar notificações baseadas no status
    if (status === 'PAID') {
      // Enviar WhatsApp com PDF quando status for PAID
      if (order.client.phone) {
        try {
          const paidData = {
            clientName: order.client.name,
            clientPhone: order.client.phone,
            clientEmail: order.client.email,
            orderNumber: order.orderNumber,
            storeName: order.store.name,
            companyName: order.store.company.name,
            companyId: order.store.company.id,
            services: order.services.map((s) => ({
              name: displayServiceName(s),
              price: chargedPrice(s),
              quantity: s.quantity,
              description: s.description,
              equipments: s.equipments.map((e) => e.equipment.name),
            })),
            products: order.products.map((p) => ({
              name: p.name,
              quantity: p.quantity,
              unitPrice: Number(p.unitPrice),
            })),
            totalAmount: Number(order.totalAmount),
            discountPercent: order.isVipOrder ? 0 : Number(order.discountPercent),
            description: order.description,
            createdAt: order.createdAt,
            finishedAt: order.finishedAt,
            paidAt: order.paidAt,
          }

          await sendOrderPaidWhatsApp(paidData)
        } catch (whatsappError) {
          console.error('Erro ao enviar WhatsApp com PDF:', whatsappError)
          // Não falhar a requisição por causa do WhatsApp
        }
      }
    } else {
      // Dados comuns para notificações (status diferentes de PAID)
      const notificationData = {
        clientName: order.client.name,
        clientPhone: order.client.phone,
        clientEmail: order.client.email || '',
        orderNumber: order.orderNumber,
        storeName: order.store.name,
        companyName: order.store.company.name,
        companyId: order.store.company.id,
        status: status as 'RECEIVED' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED',
        pausedReason: status === 'PAUSED' ? (pausedReason || undefined) : undefined,
        services: order.services.map((s) => ({
          name: displayServiceName(s),
          price: chargedPrice(s),
          quantity: s.quantity,
        })),
        totalAmount: Number(order.totalAmount),
      }

      // Enviar notificação WhatsApp para mudanças de status (exceto PAID)
      if (order.client.phone && !order.whatsappSent) {
        try {
          const whatsappSent = await sendOrderStatusWhatsApp(notificationData)

          if (whatsappSent) {
            // Marcar WhatsApp como enviado apenas se foi finalizado (para evitar múltiplas mensagens)
            if (status === 'FINISHED') {
              await prisma.serviceOrder.update({
                where: { id },
                data: { whatsappSent: true },
              })
            }
          }
        } catch (whatsappError) {
          console.error('Erro ao enviar WhatsApp:', whatsappError)
          // Não falhar a requisição por causa do WhatsApp
        }
      }

      // Enviar email se finalizado e cliente tem email
      if (status === 'FINISHED' && order.client.email && !order.emailSent) {
        try {
          await sendOrderFinishedEmail({
            clientName: notificationData.clientName,
            clientEmail: notificationData.clientEmail,
            orderNumber: notificationData.orderNumber,
            storeName: notificationData.storeName,
            companyName: notificationData.companyName,
            services: notificationData.services,
            totalAmount: notificationData.totalAmount,
          })

          // Marcar email como enviado
          await prisma.serviceOrder.update({
            where: { id },
            data: { emailSent: true },
          })
        } catch (emailError) {
          console.error('Erro ao enviar email:', emailError)
          // Não falhar a requisição por causa do email
        }
      }
    }

    return NextResponse.json(order)
  } catch (error) {
    console.error('Erro ao atualizar ordem:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar ordem de serviço' },
      { status: 500 }
    )
  }
}

// PUT /api/orders/[id] - Atualizar ordem completa (incluindo serviços)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    // Login + OS de uma loja da empresa do usuário (outra empresa responde 404)
    const { user, error } = await requireOrderAccess(id)
    if (error) return error

    const body = await request.json()
    const validatedData = serviceOrderSchema.parse(body)

    const usageError = packageUsageInputError(validatedData.services)
    if (usageError) return NextResponse.json({ error: usageError }, { status: 400 })

    const existingOrder = await prisma.serviceOrder.findUnique({
      where: { id },
      include: { store: true },
    })

    if (!existingOrder) {
      return NextResponse.json(
        { error: 'Ordem de serviço não encontrada' },
        { status: 404 }
      )
    }

    // Pacotes vendidos nesta OS: sem packageSales no corpo, as vendas gravadas ficam como estão
    const existingSales = await prisma.clientPackage.findMany({
      where: { orderId: id, status: 'ACTIVE' },
      select: { id: true, price: true },
    })
    const existingSaleIds = new Set(existingSales.map((s) => s.id))
    const keepIds = new Set(validatedData.packageSales?.keepIds ?? existingSaleIds)
    const addPackageIds = validatedData.packageSales?.addPackageIds ?? []
    if (Array.from(keepIds).some((saleId) => !existingSaleIds.has(saleId))) {
      return NextResponse.json({ error: 'Pacote vendido não pertence a esta OS' }, { status: 400 })
    }
    const removedSaleIds = existingSales.filter((s) => !keepIds.has(s.id)).map((s) => s.id)
    if ((addPackageIds.length > 0 || removedSaleIds.length > 0) && !canSellPackages(user!.role)) {
      return NextResponse.json({ error: 'Você não tem permissão para vender ou desfazer pacotes' }, { status: 403 })
    }
    const packagesToSell = await loadSellablePackages(existingOrder.storeId, addPackageIds)
    const salePrices = [
      ...existingSales.filter((s) => keepIds.has(s.id)).map((s) => Number(s.price)),
      ...packagesToSell.map((p) => p.price),
    ]

    // Calcular novo total (preserva o snapshot VIP da OS: total zerado)
    // Desconto: ausente (ou enviado pelo Funcionário, que não tem o campo) mantém o gravado
    const discountPercent =
      validatedData.discountPercent !== undefined && canSeeValues(user!.role)
        ? validatedData.discountPercent
        : Number(existingOrder.discountPercent)
    const totalAmount = orderTotalFor(
      computeOrderTotal(validatedData.services, [...validatedData.products, ...saleLines(salePrices)], discountPercent),
      existingOrder.isVipOrder
    )

    // Atualizar ordem em uma transação. A ordem importa:
    // (a) o update da OS vem PRIMEIRO e trava a linha da ordem: um PUT concorrente da mesma OS
    //     espera aqui e, ao seguir, seu deleteMany (novo statement) enxerga e apaga os itens deste;
    //     sem isso os dois conjuntos de itens sobreviveriam e o saldo seria consumido duas vezes.
    // (b) o deleteMany roda ANTES de travar/ler o saldo no helper: os consumos desta OS são
    //     apagados por cascata e não contam como usados ao recriar os itens.
    // A OS é relida dentro da transação: um erro nessa leitura não deixa um 500 após o commit.
    const order = await prisma.$transaction(async (tx) => {
      await tx.serviceOrder.update({
        where: { id },
        data: {
          description: validatedData.description,
          totalAmount,
          discountPercent,
          ...(validatedData.createdAt && { createdAt: orderDateFromInput(validatedData.createdAt) }),
        },
      })
      // Vínculos atuais ANTES do deleteMany (a cascata os apaga): arquivados já vinculados
      // continuam aceitos na edição
      const [linked, linkedByProducts] = await Promise.all([
        tx.orderServiceEquipment.findMany({ where: { orderService: { orderId: id } }, select: { equipmentId: true } }),
        tx.orderProductEquipment.findMany({ where: { orderProduct: { orderId: id } }, select: { equipmentId: true } }),
      ])
      // O cliente da OS não muda na edição: valida sempre contra o cliente gravado
      await lockAndValidateOrderEquipments(tx, {
        clientId: existingOrder.clientId,
        items: [...validatedData.services, ...validatedData.products],
        alreadyLinked: new Set([...linked, ...linkedByProducts].map((l) => l.equipmentId)),
      })
      await tx.orderService.deleteMany({ where: { orderId: id } })
      // Depois do deleteMany (o consumo desta OS não conta como uso) e antes dos itens (o saldo
      // lido já não tem o pacote desfeito e já tem o vendido agora)
      await cancelPackageSales(tx, { orderId: id, ids: removedSaleIds })
      await createPackageSales(tx, {
        orderId: id,
        clientId: existingOrder.clientId,
        sellerId: user!.id,
        packages: packagesToSell,
      })
      await createOrderItemsWithPackages(tx, {
        orderId: id,
        clientId: existingOrder.clientId,
        items: validatedData.services,
      })
      // As linhas de pacote vendido são da API (não vêm do formulário): ficam
      await tx.orderProduct.deleteMany({ where: { orderId: id, clientPackageId: null } })
      await createOrderProducts(tx, { orderId: id, storeId: existingOrder.storeId, products: validatedData.products })
      // OS já concluída: as trocas de componente acompanham as linhas de serviço editadas
      if (isDone(existingOrder.status)) await syncOrderMaintenance(tx, id)
      return tx.serviceOrder.findUniqueOrThrow({
        where: { id },
        include: {
          client: true,
          createdBy: { select: { id: true, name: true } },
          store: true,
          services: orderServicesInclude,
          products: orderProductsInclude,
        },
      })
    }, ORDER_TRANSACTION_OPTIONS)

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
              storeId: existingOrder.storeId,
            },
          })
          console.log(`Serviço "${service.serviceName}" salvo globalmente`)
        } catch (serviceError) {
          console.error('Erro ao salvar serviço globalmente:', serviceError)
        }
      }
    }

    return NextResponse.json(order)
  } catch (error) {
    console.error('Erro ao atualizar ordem:', error)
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
      { error: 'Erro ao atualizar ordem de serviço' },
      { status: 500 }
    )
  }
}

// DELETE /api/orders/[id] - Deletar ordem
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    // Login + OS de uma loja da empresa do usuário (outra empresa responde 404)
    const access = await requireOrderAccess(id)
    if (access.error) return access.error

    const existingOrder = await prisma.serviceOrder.findUnique({
      where: { id },
    })

    if (!existingOrder) {
      return NextResponse.json(
        { error: 'Ordem de serviço não encontrada' },
        { status: 404 }
      )
    }

    // Pacote vendido nesta OS: é cancelado junto; se já foi usado em outra OS, a exclusão é recusada
    await prisma.$transaction(async (tx) => {
      const sales = await tx.clientPackage.findMany({ where: { orderId: id, status: 'ACTIVE' }, select: { id: true } })
      await cancelPackageSales(tx, {
        orderId: id,
        ids: sales.map((s) => s.id),
        usedElsewhereMessage: (name) =>
          `Esta OS vendeu o pacote "${name}", que já foi usado em outra OS. Ela não pode ser excluída.`,
      })
      await tx.serviceOrder.delete({ where: { id } })
    }, ORDER_TRANSACTION_OPTIONS)

    return NextResponse.json({ message: 'Ordem de serviço deletada com sucesso' })
  } catch (error) {
    const mapped = packageSaleErrorResponse(error)
    if (mapped) return mapped
    console.error('Erro ao deletar ordem:', error)
    return NextResponse.json(
      { error: 'Erro ao deletar ordem de serviço' },
      { status: 500 }
    )
  }
}
