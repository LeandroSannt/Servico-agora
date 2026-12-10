import type { Prisma } from '@prisma/client'

export class ProductAccessError extends Error {
  constructor() {
    super('Produto não pertence à empresa da OS')
    this.name = 'ProductAccessError'
  }
}

interface Input {
  name: string
  quantity: number
  unitPrice: number
  productId?: string
  saveToCatalog?: boolean
  equipmentIds?: string[]
}

/**
 * Produtos da OS: do catálogo de qualquer loja da empresa (compartilhado); o produto novo salvo
 * no catálogo nasce na loja da OS.
 */
export async function resolveOrderProducts(
  tx: Prisma.TransactionClient,
  { storeId, companyId }: { storeId: string; companyId: string },
  products: Input[]
) {
  const ids = Array.from(new Set(products.map((p) => p.productId).filter((x): x is string => !!x)))
  if (ids.length > 0) {
    const found = await tx.product.findMany({ where: { id: { in: ids }, store: { companyId } }, select: { id: true } })
    if (found.length !== ids.length) throw new ProductAccessError()
  }
  const out: { name: string; quantity: number; unitPrice: number; productId: string | null; equipmentIds: string[] }[] = []
  for (const p of products) {
    let productId = p.productId ?? null
    if (!productId && p.saveToCatalog === true) {
      const created = await tx.product.create({ data: { name: p.name, price: p.unitPrice, storeId } })
      productId = created.id
    }
    out.push({ name: p.name, quantity: p.quantity, unitPrice: p.unitPrice, productId, equipmentIds: p.equipmentIds ?? [] })
  }
  return out
}

/**
 * Grava os produtos da OS com os equipamentos de cada um. Os equipamentos já devem ter sido
 * validados (lockAndValidateOrderEquipments) na mesma transação.
 */
export async function createOrderProducts(
  tx: Prisma.TransactionClient,
  { orderId, storeId, companyId, products }: { orderId: string; storeId: string; companyId: string; products: Input[] }
) {
  const resolved = await resolveOrderProducts(tx, { storeId, companyId }, products)
  for (const p of resolved) {
    // Um a um: a ordem de exibição é createdAt+id, como nos itens de serviço
    await tx.orderProduct.create({
      data: {
        orderId,
        name: p.name,
        quantity: p.quantity,
        unitPrice: p.unitPrice,
        productId: p.productId,
        equipments: p.equipmentIds.length
          ? { create: p.equipmentIds.map((equipmentId) => ({ equipmentId })) }
          : undefined,
      },
    })
  }
}
