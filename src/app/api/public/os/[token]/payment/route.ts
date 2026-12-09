import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { isPublicTokenShape } from '@/lib/orders/public-link'
import { paymentBlockState, createOrderCharge } from '@/lib/payments/order-charge'
import { createOrderChargeSchema } from '@/lib/validations/order-payment'
import { paymentErrorResponse } from '@/lib/payments/http'
import { createRateLimiter } from '@/lib/strava/client-signup'

type Ctx = { params: Promise<{ token: string }> }

// Link público sem login: segura quem fica gerando cobrança no Asaas sem parar
const allowCharge = createRateLimiter(10, 10 * 60 * 1000)

const notFound = () => NextResponse.json({ error: 'Ordem de serviço não encontrada' }, { status: 404 })

async function orderIdFor(token: string): Promise<string | null> {
  if (!isPublicTokenShape(token)) return null
  const order = await prisma.serviceOrder.findUnique({ where: { publicToken: token }, select: { id: true } })
  return order?.id ?? null
}

// Os alertas são só da equipe: o campo sai por inteiro
async function publicState(orderId: string) {
  const { alerts: _alerts, ...state } = await paymentBlockState(orderId)
  void _alerts
  return state
}

// GET — estado do bloco "Pagamento" no link público (sem login, sem alertas)
export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const orderId = await orderIdFor((await params).token)
    if (!orderId) return notFound()
    return NextResponse.json(await publicState(orderId))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}

// POST — o cliente gera a cobrança pelo link
export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    const token = (await params).token
    const origin = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'
    if (!allowCharge(`${token}:${origin}`)) {
      return NextResponse.json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' }, { status: 429 })
    }
    const orderId = await orderIdFor(token)
    if (!orderId) return notFound()
    const input = createOrderChargeSchema.parse(await request.json())
    await createOrderCharge(orderId, input)
    return NextResponse.json(await publicState(orderId))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}
