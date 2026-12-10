import prisma from '@/lib/prisma'

/**
 * Empresa da loja em uso numa OS ou num pacote, para listar só os cadastros compartilhados
 * daquela empresa. Loja inexistente devolve um id que não casa com nada.
 */
export async function companyOfStore(storeId: string | null): Promise<string | null> {
  if (!storeId) return null
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { companyId: true } })
  return store?.companyId ?? '__none__'
}
