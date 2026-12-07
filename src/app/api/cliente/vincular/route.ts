import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import prisma from '@/lib/prisma'
import { createClientSession } from '@/lib/strava/session'

export async function POST(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host')
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  const baseUrl = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL('/', request.url).origin
  const store = await cookies()

  const athleteRaw = store.get('strava-athlete')?.value
  if (!athleteRaw) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=session_expired`, 303)
  }

  let athlete: {
    id: number
    firstname: string
    lastname: string
    accessToken: string
    refreshToken: string
    expiresAt: number
  }
  try {
    athlete = JSON.parse(athleteRaw)
  } catch {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=invalid_session`, 303)
  }

  const body = await request.formData()
  const phone = (body.get('phone') as string)?.replace(/\D/g, '')

  if (!phone || phone.length < 10) {
    return NextResponse.redirect(`${baseUrl}/cliente/vincular?error=invalid_phone`, 303)
  }

  // Find client by phone (match last 8-9 digits to handle formatting differences)
  const phoneSuffix = phone.slice(-9)
  const candidates = await prisma.client.findMany({
    where: { phone: { endsWith: phoneSuffix } },
  })
  const client = candidates.find(
    (c) => c.phone.replace(/\D/g, '') === phone
  ) ?? candidates.find(
    (c) => c.phone.replace(/\D/g, '').endsWith(phoneSuffix)
  )

  if (!client) {
    return NextResponse.redirect(`${baseUrl}/cliente/vincular?error=not_found`, 303)
  }

  // Check if already linked to a different Strava account
  if (client.stravaAthleteId && client.stravaAthleteId !== athlete.id) {
    return NextResponse.redirect(`${baseUrl}/cliente/vincular?error=already_linked`, 303)
  }

  // Check if another client already uses this Strava account
  const existingLink = await prisma.client.findUnique({
    where: { stravaAthleteId: athlete.id },
  })
  if (existingLink && existingLink.id !== client.id) {
    return NextResponse.redirect(`${baseUrl}/cliente/vincular?error=strava_in_use`, 303)
  }

  // Link Strava account
  await prisma.client.update({
    where: { id: client.id },
    data: {
      stravaAthleteId: athlete.id,
      stravaAccessToken: athlete.accessToken,
      stravaRefreshToken: athlete.refreshToken,
      stravaTokenExpiresAt: new Date(athlete.expiresAt * 1000),
    },
  })

  store.delete('strava-athlete')
  await createClientSession(client.id)
  return NextResponse.redirect(`${baseUrl}/cliente`, 303)
}
