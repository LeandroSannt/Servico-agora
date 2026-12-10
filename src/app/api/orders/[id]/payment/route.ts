import { NextRequest, NextResponse } from 'next/server'
import { requireOrderAccess } from '@/lib/orders/access'
import { paymentBlockState, createOrderCharge, cancelOpenCharge } from '@/lib/payments/order-charge'
import { createOrderChargeSchema } from '@/lib/validations/order-payment'
import { paymentErrorResponse } from '@/lib/payments/http'

type Ctx = { params: Promise<{ id: string }> }

// GET — estado do bloco "Pagamento" (com os alertas da equipe)
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    return NextResponse.json(await paymentBlockState(id))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}

// POST — gera a cobrança (Pix ou cartão parcelado) e devolve o estado atualizado
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    const input = createOrderChargeSchema.parse(await request.json())
    await createOrderCharge(id, input)
    return NextResponse.json(await paymentBlockState(id))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}

// DELETE — cancela a cobrança aberta
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    await cancelOpenCharge(id)
    return NextResponse.json(await paymentBlockState(id))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}
