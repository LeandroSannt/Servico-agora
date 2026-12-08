import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { requireAuth, type AuthUser } from '@/lib/auth-utils'
import { denyIfNoStoreAccess } from '@/lib/packages/store-access'

type Access =
  | { error: NextResponse; user?: never; service?: never }
  | { error: null; user: AuthUser; service: { id: string; storeId: string } }

/** Login + serviço existente + loja do serviço acessível ao usuário (mesma regra dos clientes). */
export async function requireServiceAccess(serviceId: string, verb?: string): Promise<Access> {
  const { user, error } = await requireAuth()
  if (error) return { error }
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, storeId: true, store: { select: { id: true, companyId: true } } },
  })
  if (!service) return { error: NextResponse.json({ error: 'Serviço não encontrado' }, { status: 404 }) }
  const denied = denyIfNoStoreAccess(user!, service.store, verb)
  if (denied) return { error: denied }
  return { error: null, user: user!, service: { id: service.id, storeId: service.storeId } }
}
