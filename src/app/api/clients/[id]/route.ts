import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { clientSchema } from '@/lib/validations'
import { normalizeVipCompanyName } from '@/lib/vip'
import { requireClientAccess } from '@/lib/equipments/client-access'
import { denyIfCannotMoveToStore } from '@/lib/store-record-access'

// GET /api/clients/[id] - Buscar cliente por ID
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { error } = await requireClientAccess(id)
    if (error) return error

    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        store: true,
        serviceOrders: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            services: true,
          },
        },
        _count: {
          select: { serviceOrders: true },
        },
      },
    })

    if (!client) {
      return NextResponse.json(
        { error: 'Cliente não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(client)
  } catch (error) {
    console.error('Erro ao buscar cliente:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar cliente' },
      { status: 500 }
    )
  }
}

// PUT /api/clients/[id] - Atualizar cliente
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { user, error } = await requireClientAccess(id, 'editar')
    if (error) return error

    const body = await request.json()
    const validatedData = clientSchema.partial().parse(body)

    const existingClient = await prisma.client.findUnique({
      where: { id },
    })

    if (!existingClient) {
      return NextResponse.json(
        { error: 'Cliente não encontrado' },
        { status: 404 }
      )
    }

    const moveDenied = await denyIfCannotMoveToStore(user, existingClient.storeId, validatedData.storeId)
    if (moveDenied) return moveDenied

    // Nome da empresa só existe para VIP; ao desmarcar VIP é limpo
    const { isVip: vipInput, vipCompanyName: vipNameInput, ...rest } = validatedData
    const vipData: { isVip?: boolean; vipCompanyName?: string | null } = {}
    if (vipInput !== undefined || vipNameInput !== undefined) {
      const isVip = vipInput ?? existingClient.isVip
      vipData.isVip = isVip
      vipData.vipCompanyName = normalizeVipCompanyName(isVip, vipNameInput ?? existingClient.vipCompanyName)
    }

    const client = await prisma.client.update({
      where: { id },
      data: { ...rest, ...vipData },
      include: {
        store: {
          select: { id: true, name: true },
        },
      },
    })

    return NextResponse.json(client)
  } catch (error) {
    console.error('Erro ao atualizar cliente:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar cliente' },
      { status: 500 }
    )
  }
}

// DELETE /api/clients/[id] - Deletar cliente
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { error } = await requireClientAccess(id, 'excluir')
    if (error) return error

    // Vendas de pacote já foram pagas e somam na receita; o cascade as apagaria junto com o cliente
    const soldPackages = await prisma.clientPackage.count({ where: { clientId: id } })
    if (soldPackages > 0) {
      return NextResponse.json(
        { error: 'Cliente possui pacotes vendidos e não pode ser excluído' },
        { status: 400 }
      )
    }

    await prisma.client.delete({
      where: { id },
    })

    return NextResponse.json({ message: 'Cliente deletado com sucesso' })
  } catch (error) {
    console.error('Erro ao deletar cliente:', error)
    return NextResponse.json(
      { error: 'Erro ao deletar cliente' },
      { status: 500 }
    )
  }
}
