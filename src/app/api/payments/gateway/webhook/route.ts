import { NextRequest, NextResponse } from 'next/server'
import { checkGatewayWebhook, reactivateGatewayWebhook } from '@/lib/payments/gateway'
import { gatewayErrorResponse, resolveGatewayCompany } from '@/lib/payments/route-helpers'

// POST /api/payments/gateway/webhook - { action: 'check' | 'reactivate' }
export async function POST(request: NextRequest) {
  const target = await resolveGatewayCompany(request)
  if (target.error) return target.error
  try {
    const body = (await request.json().catch(() => null)) as { action?: unknown } | null
    if (body?.action === 'check') return NextResponse.json(await checkGatewayWebhook(target.companyId))
    if (body?.action === 'reactivate') return NextResponse.json(await reactivateGatewayWebhook(target.companyId))
    return NextResponse.json({ error: 'Ação inválida' }, { status: 400 })
  } catch (e) {
    return gatewayErrorResponse(e, 'webhook')
  }
}
