import type { StravaTokenResponse, StravaAthlete, StravaActivity, StravaGear } from './types'
import { stravaConfig } from './config'

const STRAVA_API = 'https://www.strava.com/api/v3'
const STRAVA_TOKEN = 'https://www.strava.com/oauth/token'

export async function exchangeCodeForTokens(code: string): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = stravaConfig()
  const res = await fetch(STRAVA_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Strava token exchange failed: ${res.status} ${text}`)
  }
  return res.json()
}

export async function refreshAccessToken(refreshToken: string): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = stravaConfig()
  const res = await fetch(STRAVA_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Strava token refresh failed: ${res.status} ${text}`)
  }
  return res.json()
}

export async function fetchAthleteProfile(accessToken: string): Promise<StravaAthlete> {
  const res = await fetch(`${STRAVA_API}/athlete`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`Strava athlete fetch failed: ${res.status}`)
  return res.json()
}

export async function fetchAthleteGear(accessToken: string): Promise<StravaGear[]> {
  const athlete = await fetchAthleteProfile(accessToken)
  return [...(athlete.bikes || []), ...(athlete.shoes || [])]
}

export async function fetchAthleteActivities(
  accessToken: string,
  params: { page?: number; per_page?: number; after?: number } = {}
): Promise<StravaActivity[]> {
  const query = new URLSearchParams()
  if (params.page) query.set('page', String(params.page))
  if (params.per_page) query.set('per_page', String(params.per_page))
  if (params.after) query.set('after', String(params.after))

  const res = await fetch(`${STRAVA_API}/athlete/activities?${query}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`Strava activities fetch failed: ${res.status}`)
  return res.json()
}
