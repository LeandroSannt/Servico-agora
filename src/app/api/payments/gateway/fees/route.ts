import { NextRequest, NextResponse } from 'next/server'
import { refreshGatewayFees } from '@/lib/payments/gateway'
import { gatewayErrorResponse, resolveGatewayCompany } from '@/lib/payments/route-helpers'

// POST /api/payments/gateway/fees - lê de novo as taxas do contrato Asaas da empresa
export async function POST(request: NextRequest) {
  const target = await resolveGatewayCompany(request)
  if (target.error) return target.error
  try {
    return NextResponse.json(await refreshGatewayFees(target.companyId))
  } catch (e) {
    return gatewayErrorResponse(e, 'fees')
  }
}
