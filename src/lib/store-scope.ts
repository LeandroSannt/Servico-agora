import type { AuthUser } from '@/lib/auth-utils'

/**
 * Filtro de leitura dos cadastros que pertencem a uma loja (clientes, serviços, produtos):
 * SUPER_ADMIN vê tudo; COMPANY_ADMIN as lojas da própria empresa; MANAGER e EMPLOYEE só a
 * própria loja. É a mesma regra do acesso por registro (`denyIfNoStoreAccess`).
 * A loja pedida pela tela só vale para quem pode ver mais de uma loja.
 */
export function storeScopeWhere(
  user: Pick<AuthUser, 'role' | 'companyId' | 'storeId'>,
  requestedStoreId?: string | null
): Record<string, unknown> {
  const where: Record<string, unknown> = {}
  if (user.role === 'SUPER_ADMIN') {
    if (requestedStoreId) where.storeId = requestedStoreId
    return where
  }
  if (user.role === 'COMPANY_ADMIN') {
    // Sem empresa vinculada: não enxerga nada (nunca todas)
    where.store = { companyId: user.companyId ?? '__none__' }
    if (requestedStoreId) where.storeId = requestedStoreId
    return where
  }
  // MANAGER/EMPLOYEE: sempre a própria loja, ignorando o filtro pedido
  where.storeId = user.storeId ?? '__none__'
  return where
}
