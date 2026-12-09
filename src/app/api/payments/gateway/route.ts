import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { connectGatewayKey, disconnectGatewayKey, loadGatewayView } from '@/lib/payments/gateway'
import { gatewayErrorResponse, resolveGatewayCompany } from '@/lib/payments/route-helpers'

const putSchema = z.object({
  apiKey: z.string().optional(),
  maxInstallments: z.number(),
})

// GET /api/payments/gateway - situação do gateway da empresa (nunca devolve a chave)
export async function GET(request: NextRequest) {
  const target = await resolveGatewayCompany(request)
  if (target.error) return target.error
  try {
    return NextResponse.json(await loadGatewayView(target.companyId))
  } catch (e) {
    return gatewayErrorResponse(e, 'GET')
  }
}

// PUT /api/payments/gateway - conecta/atualiza a chave do Asaas e o máximo de parcelas
export async function PUT(request: NextRequest) {
  const target = await resolveGatewayCompany(request)
  if (target.error) return target.error
  try {
    const parsed = putSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    return NextResponse.json(await connectGatewayKey(target.companyId, parsed.data))
  } catch (e) {
    return gatewayErrorResponse(e, 'PUT')
  }
}

// DELETE /api/payments/gateway - remove a chave (e o webhook no Asaas)
export async function DELETE(request: NextRequest) {
  const target = await resolveGatewayCompany(request)
  if (target.error) return target.error
  try {
    return NextResponse.json(await disconnectGatewayKey(target.companyId))
  } catch (e) {
    return gatewayErrorResponse(e, 'DELETE')
  }
}
