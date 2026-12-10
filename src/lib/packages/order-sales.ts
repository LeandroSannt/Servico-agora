import { NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'

export { canSellPackages } from './sellers'

/** Venda de pacote na OS recusada; a rota responde com o status e a mensagem. */
export class PackageSaleError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'PackageSaleError'
  }
}

export function packageSaleErrorResponse(error: unknown): NextResponse | null {
  return error instanceof PackageSaleError ? NextResponse.json({ error: error.message }, { status: error.status }) : null
}

/** Nome da linha cobrada na OS. */
export const packageSaleLineName = (packageName: string) => `Pacote: ${packageName}`

export interface SellablePackage {
  id: string
  name: string
  quantity: number
  price: number
  serviceId: string
}

/**
 * Carrega os pacotes a vender (ids podem repetir: dois do mesmo pacote) e valida empresa (pacotes
 * são compartilhados pelas lojas da empresa), pacote ativo e serviço ativo. Devolve um item por id pedido, na mesma ordem.
 */
export async function loadSellablePackages(companyId: string, packageIds: string[]): Promise<SellablePackage[]> {
  if (packageIds.length === 0) return []
  const unique = Array.from(new Set(packageIds))
  const found = await prisma.servicePackage.findMany({
    where: { id: { in: unique } },
    select: {
      id: true,
      name: true,
      quantity: true,
      price: true,
      isActive: true,
      store: { select: { companyId: true } },
      serviceId: true,
      service: { select: { isActive: true } },
    },
  })
  const byId = new Map(found.map((p) => [p.id, p]))
  return packageIds.map((id) => {
    const pkg = byId.get(id)
    if (!pkg || pkg.store.companyId !== companyId) throw new PackageSaleError(400, 'Pacote não pertence à empresa da OS')
    if (!pkg.isActive) throw new PackageSaleError(400, `Pacote "${pkg.name}" está inativo`)
    if (!pkg.service.isActive) throw new PackageSaleError(400, `Serviço do pacote "${pkg.name}" está inativo`)
    return { id: pkg.id, name: pkg.name, quantity: pkg.quantity, price: Number(pkg.price), serviceId: pkg.serviceId }
  })
}

/**
 * Vende os pacotes na OS: cria o pacote do cliente já ativo (com saldo para os itens desta OS,
 * que são criados depois na mesma transação) e a linha cobrada da OS.
 */
export async function createPackageSales(
  tx: Prisma.TransactionClient,
  { orderId, clientId, sellerId, packages }: { orderId: string; clientId: string; sellerId: string; packages: SellablePackage[] }
) {
  for (const pkg of packages) {
    const sale = await tx.clientPackage.create({
      data: {
        clientId,
        packageId: pkg.id,
        serviceId: pkg.serviceId,
        name: pkg.name,
        quantity: pkg.quantity,
        price: pkg.price,
        soldById: sellerId,
        orderId,
      },
      select: { id: true },
    })
    await tx.orderProduct.create({
      data: { orderId, name: packageSaleLineName(pkg.name), quantity: 1, unitPrice: pkg.price, clientPackageId: sale.id },
    })
  }
}

/**
 * Desfaz vendas de pacote desta OS: cancela o pacote e remove a linha cobrada. Recusa (409) se o
 * pacote já foi usado em outra OS. Rodar depois de apagar os itens desta OS (o consumo da
 * própria OS sai pela cascata e não conta).
 */
export async function cancelPackageSales(
  tx: Prisma.TransactionClient,
  {
    orderId,
    ids,
    usedElsewhereMessage = (name) => `O pacote "${name}" já foi usado em outra OS e não pode ser desfeito`,
  }: { orderId: string; ids: string[]; usedElsewhereMessage?: (packageName: string) => string }
) {
  if (ids.length === 0) return
  // Mesma trava do salvamento de OS e do cancelamento avulso: consumo concorrente espera aqui
  const locked = await tx.$queryRaw<{ id: string; name: string }[]>`
    SELECT id, name FROM client_packages
    WHERE id = ANY(${ids}) AND order_id = ${orderId} AND status = 'ACTIVE'
    ORDER BY id
    FOR UPDATE`
  if (locked.length === 0) return
  const lockedIds = locked.map((r) => r.id)
  const usedElsewhere = await tx.packageUsage.findFirst({
    where: { clientPackageId: { in: lockedIds }, orderId: { not: orderId } },
    select: { clientPackageId: true },
  })
  if (usedElsewhere) {
    const name = locked.find((r) => r.id === usedElsewhere.clientPackageId)?.name ?? ''
    throw new PackageSaleError(409, usedElsewhereMessage(name))
  }
  await tx.clientPackage.updateMany({
    where: { id: { in: lockedIds } },
    data: { status: 'CANCELLED', cancelledAt: new Date() },
  })
  await tx.orderProduct.deleteMany({ where: { clientPackageId: { in: lockedIds } } })
}

/** Linhas cobradas (quantidade 1) para o cálculo do total. */
export const saleLines = (prices: number[]) => prices.map((unitPrice) => ({ quantity: 1, unitPrice }))
