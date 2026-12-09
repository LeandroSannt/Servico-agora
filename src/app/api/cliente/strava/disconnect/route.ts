import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getLoggedClientId, clearClientSession } from '@/lib/strava/session'
import { requestBaseUrl } from '@/lib/strava/request-base-url'
import { revokeStravaAuthorization } from '@/lib/strava/api'

export async function POST(request: NextRequest) {
  const baseUrl = requestBaseUrl(request)
  const clientId = await getLoggedClientId()
  if (!clientId) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=session_expired`, 303)
  }

  const before = await prisma.client.findUnique({
    where: { id: clientId },
    select: { stravaAccessToken: true, stravaRefreshToken: true, stravaTokenExpiresAt: true },
  })

  const client = await prisma.client.update({
    where: { id: clientId },
    data: {
      stravaAccessToken: null,
      stravaRefreshToken: null,
      stravaTokenExpiresAt: null,
    },
    select: { passwordHash: true },
  })

  // Avisa o Strava para liberar a vaga do atleta no limite de conectados do app.
  // Se o Strava falhar, o cliente continua desconectado aqui; só fica registrado no log.
  if (before?.stravaAccessToken) {
    try {
      await revokeStravaAuthorization({
        accessToken: before.stravaAccessToken,
        refreshToken: before.stravaRefreshToken,
        expiresAt: before.stravaTokenExpiresAt,
      })
    } catch (err) {
      console.error('Strava deauthorize failed for client', clientId, err)
    }
  }

  // Quem tem senha continua logado, só sem o Strava. Quem só entra pelo Strava não teria
  // como voltar ao painel sem reconectar, então sai.
  if (client.passwordHash) {
    return NextResponse.redirect(`${baseUrl}/cliente?strava=disconnected`, 303)
  }
  await clearClientSession()
  return NextResponse.redirect(`${baseUrl}/cliente/login`, 303)
}
