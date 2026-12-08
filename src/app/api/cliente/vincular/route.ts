import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import prisma from '@/lib/prisma'
import { createClientSession } from '@/lib/strava/session'
import { requestBaseUrl } from '@/lib/strava/request-base-url'
import { stravaPhotoUrl } from '@/lib/strava/profile-photo'

export async function POST(request: NextRequest) {
  const baseUrl = requestBaseUrl(request)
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
    profileUrl?: string | null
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

  let clientId: string

  if (client) {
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

    // Link Strava account to existing client
    await prisma.client.update({
      where: { id: client.id },
      data: {
        stravaAthleteId: athlete.id,
        stravaAccessToken: athlete.accessToken,
        stravaRefreshToken: athlete.refreshToken,
        stravaTokenExpiresAt: new Date(athlete.expiresAt * 1000),
        stravaProfileUrl: stravaPhotoUrl(athlete.profileUrl),
      },
    })
    clientId = client.id
  } else {
    // Auto-register: create new client with default store
    const defaultStore = await prisma.store.findFirst({ orderBy: { createdAt: 'asc' } })
    if (!defaultStore) {
      return NextResponse.redirect(`${baseUrl}/cliente/vincular?error=no_store`, 303)
    }

    const newClient = await prisma.client.create({
      data: {
        name: `${athlete.firstname} ${athlete.lastname}`.trim(),
        phone,
        storeId: defaultStore.id,
        stravaAthleteId: athlete.id,
        stravaAccessToken: athlete.accessToken,
        stravaRefreshToken: athlete.refreshToken,
        stravaTokenExpiresAt: new Date(athlete.expiresAt * 1000),
        stravaProfileUrl: stravaPhotoUrl(athlete.profileUrl),
      },
    })
    clientId = newClient.id
  }

  store.delete('strava-athlete')
  await createClientSession(clientId)
  return NextResponse.redirect(`${baseUrl}/cliente`, 303)
}
