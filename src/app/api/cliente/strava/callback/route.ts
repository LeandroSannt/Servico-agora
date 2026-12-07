import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import prisma from '@/lib/prisma'
import { exchangeCodeForTokens } from '@/lib/strava/api'
import { createClientSession } from '@/lib/strava/session'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const error = searchParams.get('error')

  const forwardedHost = request.headers.get('x-forwarded-host')
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  const baseUrl = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL('/', request.url).origin

  if (error) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=access_denied`)
  }

  if (!code || !state) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=missing_params`)
  }

  // Verify state
  const store = await cookies()
  const savedState = store.get('strava-oauth-state')?.value
  store.delete('strava-oauth-state')

  if (!savedState || savedState !== state) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=invalid_state`)
  }

  try {
    const tokens = await exchangeCodeForTokens(code)
    const athleteId = tokens.athlete.id

    // Find client by stravaAthleteId
    const client = await prisma.client.findUnique({
      where: { stravaAthleteId: athleteId },
    })

    if (client) {
      // Update tokens
      await prisma.client.update({
        where: { id: client.id },
        data: {
          stravaAccessToken: tokens.access_token,
          stravaRefreshToken: tokens.refresh_token,
          stravaTokenExpiresAt: new Date(tokens.expires_at * 1000),
        },
      })
      await createClientSession(client.id)
      return NextResponse.redirect(`${baseUrl}/cliente`)
    }

    // Client not linked yet — store athlete info and redirect to linking page
    store.set('strava-athlete', JSON.stringify({
      id: athleteId,
      firstname: tokens.athlete.firstname,
      lastname: tokens.athlete.lastname,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: tokens.expires_at,
    }), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 600, // 10 min
    })

    return NextResponse.redirect(`${baseUrl}/cliente/vincular`)
  } catch (err) {
    console.error('Strava OAuth callback error:', err)
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=token_exchange`)
  }
}
