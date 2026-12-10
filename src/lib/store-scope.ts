import type { AuthUser } from '@/lib/auth-utils'

/**
 * Filtro de leitura dos cadastros compartilhados pela empresa (clientes, serviços, produtos,
 * pacotes). Cada cadastro guarda a loja onde nasceu, mas vale para todas as lojas da empresa:
 * SUPER_ADMIN vê tudo; os demais perfis veem os cadastros de todas as lojas da própria empresa.
 * É a mesma regra do acesso por registro (`denyIfNoStoreAccess`).
 *
 * - `requestedStoreId` (filtro da tela): só refina pela loja de origem, e só para quem gerencia
 *   mais de uma loja (SUPER_ADMIN e COMPANY_ADMIN).
 * - `forCompanyId` (OS, pacote): restringe aos cadastros da empresa da loja em uso, para que um
 *   SUPER_ADMIN não veja na OS cadastros de outra empresa.
 */
export function storeScopeWhere(
  user: Pick<AuthUser, 'role' | 'companyId' | 'storeId'>,
  requestedStoreId?: string | null,
  forCompanyId?: string | null
): Record<string, unknown> {
  const where: Record<string, unknown> = {}
  if (user.role === 'SUPER_ADMIN') {
    if (forCompanyId) where.store = { companyId: forCompanyId }
    if (requestedStoreId) where.storeId = requestedStoreId
    return where
  }
  if (user.companyId) {
    // Pedido de outra empresa: não enxerga nada (nunca amplia)
    where.store = { companyId: forCompanyId && forCompanyId !== user.companyId ? '__none__' : user.companyId }
    if (requestedStoreId && user.role === 'COMPANY_ADMIN') where.storeId = requestedStoreId
    return where
  }
  // Sem empresa vinculada: COMPANY_ADMIN não vê nada; loja sem empresa fica só com a própria loja
  where.storeId = user.role === 'COMPANY_ADMIN' ? '__none__' : user.storeId ?? '__none__'
  return where
}
