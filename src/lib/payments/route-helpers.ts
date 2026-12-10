import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/auth-utils'
import { GatewayInputError, GatewayNotEnabledError } from '@/lib/payments/gateway'
import { AsaasError } from '@/lib/asaas/types'

// Empresa-alvo das rotas do gateway: COMPANY_ADMIN só enxerga a própria (ignora ?companyId=);
// SUPER_ADMIN escolhe pelo parâmetro.
export async function resolveGatewayCompany(
  request: NextRequest
): Promise<{ companyId: string; error?: undefined } | { companyId?: undefined; error: NextResponse }> {
  const { user, error } = await requireRoles(['SUPER_ADMIN', 'COMPANY_ADMIN'])
  if (error) return { error }
  const companyId =
    user!.role === 'SUPER_ADMIN' ? new URL(request.url).searchParams.get('companyId') : user!.companyId
  if (!companyId) return { error: NextResponse.json({ error: 'Empresa não informada' }, { status: 400 }) }
  return { companyId }
}

export function gatewayErrorResponse(e: unknown, context: string): NextResponse {
  if (e instanceof GatewayNotEnabledError) return NextResponse.json({ error: e.message }, { status: 403 })
  if (e instanceof GatewayInputError || e instanceof AsaasError) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
  // Erros simples com mensagem pensada para o usuário (e-mail ausente, URL base ausente)
  if (e instanceof Error && e.name === 'Error' && e.message && !('status' in e)) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
  console.error(`[gateway] ${context}`, e instanceof Error ? e.name : 'erro desconhecido')
  return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
}
