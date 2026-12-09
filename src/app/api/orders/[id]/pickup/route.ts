import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import prisma from '@/lib/prisma'
import { requireOrderAccess } from '@/lib/orders/access'
import { updateOrderPickupSchema } from '@/lib/validations'
import { decidePickupChange } from '@/lib/orders/pickup'

// GET /api/orders/[id]/pickup - Previsão de retirada e histórico de alterações (mais recente primeiro)
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error

    const order = await prisma.serviceOrder.findUniqueOrThrow({
      where: { id },
      select: {
        pickupAt: true,
        pickupChanges: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            previousPickupAt: true,
            newPickupAt: true,
            reason: true,
            createdAt: true,
            changedBy: { select: { id: true, name: true } },
          },
        },
      },
    })
    return NextResponse.json({ pickupAt: order.pickupAt, changes: order.pickupChanges })
  } catch (error) {
    console.error('Erro ao buscar previsão de retirada:', error)
    return NextResponse.json({ error: 'Erro ao buscar previsão de retirada' }, { status: 500 })
  }
}

// PATCH /api/orders/[id]/pickup - Define ou altera a previsão de retirada.
// Alterar uma previsão existente exige motivo; a OS paga (já retirada) não muda.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error

    const body = updateOrderPickupSchema.parse(await request.json())
    const next = new Date(body.pickupAt)

    const pickupAt = await prisma.$transaction(async (tx) => {
      // Trava a OS: duas alterações simultâneas não registram o mesmo "antes"
      const rows = await tx.$queryRaw<{ status: string; pickup_at: Date | null }[]>`
        SELECT status, pickup_at FROM service_orders WHERE id = ${id} FOR UPDATE`
      const current = rows[0]
      if (!current) throw new PickupError('Ordem de serviço não encontrada', 404)
      if (current.status === 'PAID') {
        throw new PickupError('OS já paga: a previsão de retirada não pode mudar', 409)
      }

      const decision = decidePickupChange(current.pickup_at, next, body.reason)
      if (decision.kind === 'error') throw new PickupError(decision.message, 400)
      if (decision.kind === 'noop') return current.pickup_at

      await tx.serviceOrder.update({ where: { id }, data: { pickupAt: next } })
      await tx.orderPickupChange.create({
        data: {
          orderId: id,
          previousPickupAt: current.pickup_at,
          newPickupAt: next,
          reason: decision.reason,
          changedById: access.user.id,
        },
      })
      return next
    })

    return NextResponse.json({ pickupAt })
  } catch (error) {
    if (error instanceof PickupError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? 'Dados inválidos' }, { status: 400 })
    }
    console.error('Erro ao alterar previsão de retirada:', error)
    return NextResponse.json({ error: 'Erro ao alterar previsão de retirada' }, { status: 500 })
  }
}

class PickupError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}
