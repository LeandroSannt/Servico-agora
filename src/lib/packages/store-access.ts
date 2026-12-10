import { NextResponse } from 'next/server'
import type { AuthUser } from '@/lib/auth-utils'

/**
 * Pode usar um cadastro (cliente, serviço, produto, pacote) desta loja? Os cadastros são
 * compartilhados pelas lojas da mesma empresa. Devolve a resposta de erro ou null se pode.
 */
export function denyIfNoStoreAccess(
  user: AuthUser,
  store: { id: string; companyId: string },
  verb = 'acessar'
): NextResponse | null {
  if (user.role === 'SUPER_ADMIN') return null
  const allowed = user.companyId ? store.companyId === user.companyId : user.storeId === store.id
  if (allowed) return null
  return user.role === 'COMPANY_ADMIN'
    ? NextResponse.json({ error: `Você não tem permissão para ${verb} esta loja` }, { status: 403 })
    : NextResponse.json({ error: `Você só pode ${verb} cadastros da sua empresa` }, { status: 403 })
}
