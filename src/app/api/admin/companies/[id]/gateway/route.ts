import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireRoles } from '@/lib/auth-utils'
import { setGatewayEnabled } from '@/lib/payments/gateway'

const bodySchema = z.object({ enabled: z.boolean() })

// PATCH /api/admin/companies/[id]/gateway - o super admin libera/desliga o gateway da empresa
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireRoles(['SUPER_ADMIN'])
  if (error) return error
  try {
    const { id } = await params
    const parsed = bodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 })
    return NextResponse.json({ status: await setGatewayEnabled(id, parsed.data.enabled) })
  } catch (e) {
    console.error('[gateway] falha ao liberar/desligar', e instanceof Error ? e.name : 'erro desconhecido')
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
