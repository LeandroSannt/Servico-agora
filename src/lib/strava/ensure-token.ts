import prisma from '@/lib/prisma'
import { refreshAccessToken } from './api'

export async function ensureStravaToken(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
      stravaAthleteId: true,
      stravaAccessToken: true,
      stravaRefreshToken: true,
      stravaTokenExpiresAt: true,
    },
  })

  if (!client?.stravaAccessToken || !client.stravaRefreshToken) {
    return null
  }

  const expiresAt = client.stravaTokenExpiresAt?.getTime() ?? 0
  const tenMinutes = 10 * 60 * 1000
  const needsRefresh = Date.now() + tenMinutes > expiresAt

  if (!needsRefresh) {
    return { accessToken: client.stravaAccessToken, client }
  }

  try {
    const tokens = await refreshAccessToken(client.stravaRefreshToken)
    await prisma.client.update({
      where: { id: clientId },
      data: {
        stravaAccessToken: tokens.access_token,
        stravaRefreshToken: tokens.refresh_token,
        stravaTokenExpiresAt: new Date(tokens.expires_at * 1000),
      },
    })
    return { accessToken: tokens.access_token, client }
  } catch (err) {
    console.error('Failed to refresh Strava token for client', clientId, err)
    return null
  }
}
