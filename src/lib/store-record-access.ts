import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import type { AuthUser } from '@/lib/auth-utils'
import { denyIfNoStoreAccess } from '@/lib/packages/store-access'

/**
 * Trocar a loja de um cadastro (cliente, serviço) exige acesso também à loja de destino.
 * Devolve a resposta de erro, ou null se a loja não muda ou o usuário pode usar a nova.
 */
export async function denyIfCannotMoveToStore(
  user: AuthUser,
  currentStoreId: string,
  targetStoreId: string | undefined
): Promise<NextResponse | null> {
  if (!targetStoreId || targetStoreId === currentStoreId) return null
  const target = await prisma.store.findUnique({
    where: { id: targetStoreId },
    select: { id: true, companyId: true },
  })
  if (!target) return NextResponse.json({ error: 'Loja não encontrada' }, { status: 404 })
  return denyIfNoStoreAccess(user, target, 'usar')
}
