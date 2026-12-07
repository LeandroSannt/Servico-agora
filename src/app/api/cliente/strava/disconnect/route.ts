import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getClientSession, clearClientSession } from '@/lib/strava/session'

export async function POST() {
  const session = await getClientSession()
  if (!session) {
    return NextResponse.redirect(new URL('/cliente/login', process.env.AUTH_URL || 'http://localhost:3001'), 303)
  }

  await prisma.client.update({
    where: { id: session.clientId },
    data: {
      stravaAccessToken: null,
      stravaRefreshToken: null,
      stravaTokenExpiresAt: null,
    },
  })

  await clearClientSession()
  return NextResponse.redirect(new URL('/cliente/login', process.env.AUTH_URL || 'http://localhost:3001'), 303)
}
