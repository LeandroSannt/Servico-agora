// Atalho da área do cliente para a página pública da OS (/os/<token>): confere que a OS é do
// cliente logado, gera o token público se ainda não existe e redireciona.
import { notFound, redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { getClientSession } from '@/lib/strava/session'
import { generatePublicToken } from '@/lib/orders/public-token'
import { publicOrderPath } from '@/lib/orders/public-link'

export const dynamic = 'force-dynamic'

export default async function ClientOrderRedirect({ params }: { params: Promise<{ id: string }> }) {
  const session = await getClientSession()
  if (!session) redirect('/cliente/login')

  const { id } = await params
  const order = await prisma.serviceOrder.findFirst({
    where: { id, clientId: session.clientId },
    select: { publicToken: true },
  })
  if (!order) notFound()

  let token = order.publicToken
  if (!token) {
    // Só grava se ainda estiver vazio: dois cliques ao mesmo tempo acabam no mesmo token
    await prisma.serviceOrder.updateMany({
      where: { id, publicToken: null },
      data: { publicToken: generatePublicToken() },
    })
    token = (await prisma.serviceOrder.findUniqueOrThrow({ where: { id }, select: { publicToken: true } })).publicToken
  }
  if (!token) notFound()

  redirect(publicOrderPath(token))
}
