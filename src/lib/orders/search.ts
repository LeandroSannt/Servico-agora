import type { Prisma } from '@prisma/client'

/**
 * Filtro do campo de busca da listagem de OS: trecho do número, da descrição, do nome do
 * cliente ou do nome de um equipamento ligado a algum serviço ou produto da OS. Sem diferenciar
 * maiúsculas. Sem termo, devolve undefined (não restringe).
 */
export function orderSearchWhere(raw: string | null | undefined): Prisma.ServiceOrderWhereInput | undefined {
  const search = raw?.trim()
  if (!search) return undefined
  const contains = { contains: search, mode: 'insensitive' as const }
  const equipmentMatch = { some: { equipment: { name: contains } } }
  return {
    OR: [
      { orderNumber: contains },
      { description: contains },
      { client: { name: contains } },
      { services: { some: { equipments: equipmentMatch } } },
      { products: { some: { equipments: equipmentMatch } } },
    ],
  }
}
