import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import prisma from '@/lib/prisma'
import { exchangeCodeForTokens, isAthleteLimitError, revokeStravaAuthorization } from '@/lib/strava/api'
import { createClientSession, getLoggedClientId } from '@/lib/strava/session'
import { requestBaseUrl } from '@/lib/strava/request-base-url'
import { decideStravaLink } from '@/lib/strava/strava-link'
import { stravaPhotoUrl } from '@/lib/strava/profile-photo'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const error = searchParams.get('error')
  const baseUrl = requestBaseUrl(request)

  // Quem já está logado (entrou com email e senha) está vinculando o Strava ao próprio cadastro:
  // o resultado volta para o painel, não para a tela de login
  const loggedClientId = await getLoggedClientId()
  const fail = (loginError: string, panelResult: 'denied' | 'error' | 'athlete_limit' = 'error') =>
    NextResponse.redirect(
      loggedClientId ? `${baseUrl}/cliente?strava=${panelResult}` : `${baseUrl}/cliente/login?error=${loginError}`
    )

  if (error) return fail('access_denied', 'denied')
  if (!code || !state) return fail('missing_params')

  // Verify state
  const store = await cookies()
  const savedState = store.get('strava-oauth-state')?.value
  store.delete('strava-oauth-state')

  if (!savedState || savedState !== state) return fail('invalid_state')

  try {
    const tokens = await exchangeCodeForTokens(code)
    const athleteId = tokens.athlete.id
    const tokenData = {
      stravaAccessToken: tokens.access_token,
      stravaRefreshToken: tokens.refresh_token,
      stravaTokenExpiresAt: new Date(tokens.expires_at * 1000),
      stravaProfileUrl: stravaPhotoUrl(tokens.athlete.profile),
    }

    // Find client by stravaAthleteId
    const client = await prisma.client.findUnique({
      where: { stravaAthleteId: athleteId },
    })

    if (loggedClientId) {
      const logged = await prisma.client.findUniqueOrThrow({
        where: { id: loggedClientId },
        select: { id: true, stravaAthleteId: true },
      })
      const outcome = decideStravaLink(logged, athleteId, client?.id ?? null)
      if (outcome === 'other_account') {
        // Essa conta do Strava não é de ninguém aqui e não vai ser vinculada: devolve a vaga.
        // Em 'in_use' não revoga, porque a revogação derrubaria o cliente que já usa essa conta.
        await revokeStravaAuthorization({
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresAt: new Date(tokens.expires_at * 1000),
        }).catch((err) => console.error('Strava deauthorize failed for unlinked athlete', athleteId, err))
      }
      if (outcome !== 'link') return NextResponse.redirect(`${baseUrl}/cliente?strava=${outcome}`)

      await prisma.client.update({
        where: { id: logged.id },
        data: { stravaAthleteId: athleteId, ...tokenData },
      })
      return NextResponse.redirect(`${baseUrl}/cliente?strava=connected`)
    }

    if (client) {
      // Update tokens
      await prisma.client.update({ where: { id: client.id }, data: tokenData })
      await createClientSession(client.id)
      return NextResponse.redirect(`${baseUrl}/cliente`)
    }

    // Client not linked yet — store athlete info and redirect to linking page
    store.set('strava-athlete', JSON.stringify({
      id: athleteId,
      firstname: tokens.athlete.firstname,
      lastname: tokens.athlete.lastname,
      profileUrl: stravaPhotoUrl(tokens.athlete.profile),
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
    if (isAthleteLimitError(err)) {
      console.error('Strava: limite de atletas conectados do app atingido')
      return fail('athlete_limit', 'athlete_limit')
    }
    console.error('Strava OAuth callback error:', err)
    return fail('token_exchange')
  }
}
