import { Prisma } from '@prisma/client'

/** Itens da OS com o consumo de pacote, em ordem estável (o OrderForm reagrupa por ordem). */
export const orderServicesInclude = {
  include: {
    packageUsage: {
      select: {
        quantity: true,
        clientPackage: { select: { id: true, name: true } },
      },
    },
    // Preço atual do catálogo: o OrderForm usa para itens 100% cobertos (gravados a R$ 0)
    service: { select: { price: true } },
    // Equipamentos da linha (nome para listagem/detalhe/PDF; isActive para o form na edição)
    equipments: {
      select: { equipment: { select: { id: true, name: true, brand: true, model: true, isActive: true } } },
      orderBy: { equipment: { name: 'asc' } },
    },
  },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
} satisfies Prisma.ServiceOrder$servicesArgs

export type OrderServiceWithUsage = Prisma.OrderServiceGetPayload<typeof orderServicesInclude>

/** Nome exibido em PDF/WhatsApp: "Limpeza (pacote)" quando coberto, "(não cobrado)" na cortesia. */
export function displayServiceName(s: {
  serviceName: string
  packageUsage: unknown | null
  notCharged?: boolean | null
}): string {
  if (s.packageUsage) return `${s.serviceName} (pacote)`
  return s.notCharged ? `${s.serviceName} (não cobrado)` : s.serviceName
}

/** Preço unitário cobrado do item gravado (0 quando não cobrado). */
export function chargedPrice(s: { price: unknown; notCharged?: boolean | null }): number {
  return s.notCharged ? 0 : Number(s.price)
}

/** Produtos avulsos da OS em ordem estável, com os equipamentos para os quais foram vendidos. */
export const orderProductsInclude = {
  include: {
    equipments: {
      select: { equipment: { select: { id: true, name: true, brand: true, model: true, isActive: true } } },
      orderBy: { equipment: { name: 'asc' } },
    },
  },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
} satisfies Prisma.ServiceOrder$productsArgs
