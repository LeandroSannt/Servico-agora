import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import prisma from '@/lib/prisma'
import { requireOrderAccess } from '@/lib/orders/access'
import { updateOrderPricingSchema } from '@/lib/validations'
import { canSeeValues } from '@/lib/values-visibility'
import { orderServicesInclude, orderProductsInclude } from '@/lib/packages/order-include'
import { applyDiscount, storedOrderSubtotal } from '@/lib/orders/pricing'
import { orderTotalFor } from '@/lib/vip'

// PATCH /api/orders/[id]/pricing - Desconto (%) e serviços não cobrados, pelo detalhe da OS.
// Vale em qualquer status até a OS ser paga (a edição completa some ao finalizar).
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    if (!canSeeValues(access.user.role)) {
      return NextResponse.json({ error: 'Sem permissão para alterar valores da OS' }, { status: 403 })
    }

    const { discountPercent, notChargedServiceIds } = updateOrderPricingSchema.parse(await request.json())
    const wanted = new Set(notChargedServiceIds)

    const order = await prisma.$transaction(async (tx) => {
      // Trava a OS: concorre com o PUT (que recria os itens) e com a mudança de status
      const rows = await tx.$queryRaw<{ status: string; is_vip_order: boolean }[]>`
        SELECT status, is_vip_order FROM service_orders WHERE id = ${id} FOR UPDATE`
      const current = rows[0]
      if (!current) throw new PricingError('Ordem de serviço não encontrada', 404)
      if (current.status === 'PAID') throw new PricingError('OS já paga: desconto e cobrança não podem mudar', 409)

      const services = await tx.orderService.findMany({
        where: { orderId: id },
        select: { id: true, price: true, quantity: true, packageUsage: { select: { id: true } } },
      })
      const known = new Set(services.map((s) => s.id))
      if (notChargedServiceIds.some((sid) => !known.has(sid))) {
        // Itens recriados por uma edição em paralelo: o detalhe está desatualizado
        throw new PricingError('Os serviços da OS mudaram; feche e abra o detalhe de novo', 409)
      }

      // Item coberto por pacote já sai a R$ 0: não recebe a marca
      const flags = services.map((s) => ({ ...s, notCharged: !s.packageUsage && wanted.has(s.id) }))
      for (const notCharged of [true, false]) {
        const ids = flags.filter((s) => s.notCharged === notCharged).map((s) => s.id)
        if (ids.length) await tx.orderService.updateMany({ where: { id: { in: ids } }, data: { notCharged } })
      }

      const products = await tx.orderProduct.findMany({
        where: { orderId: id },
        select: { unitPrice: true, quantity: true },
      })
      const totalAmount = orderTotalFor(
        applyDiscount(storedOrderSubtotal(flags, products), discountPercent),
        current.is_vip_order
      )

      return tx.serviceOrder.update({
        where: { id },
        data: { discountPercent, totalAmount },
        include: {
          client: { select: { id: true, name: true, phone: true, email: true } },
          createdBy: { select: { id: true, name: true } },
          store: { select: { id: true, name: true } },
          services: orderServicesInclude,
          products: orderProductsInclude,
        },
      })
    })

    return NextResponse.json(order)
  } catch (error) {
    if (error instanceof PricingError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Dados inválidos' }, { status: 400 })
    }
    console.error('Erro ao atualizar cobrança da OS:', error)
    return NextResponse.json({ error: 'Erro ao atualizar desconto da OS' }, { status: 500 })
  }
}

class PricingError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}
