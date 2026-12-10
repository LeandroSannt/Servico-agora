import { NextRequest, NextResponse } from 'next/server'
import { requireOrderAccess } from '@/lib/orders/access'
import { syncOrderCharge } from '@/lib/payments/reconcile'
import { paymentErrorResponse } from '@/lib/payments/http'

// POST — consulta o gateway e concilia a cobrança aberta (botão "Atualizar")
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const access = await requireOrderAccess(id)
    if (access.error) return access.error
    return NextResponse.json(await syncOrderCharge(id))
  } catch (error) {
    return paymentErrorResponse(error)
  }
}
