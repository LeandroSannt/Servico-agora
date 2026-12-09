import type { StravaTokenResponse, StravaAthlete, StravaActivity, StravaGear } from './types'
import { stravaConfig } from './config'

const STRAVA_API = 'https://www.strava.com/api/v3'
const STRAVA_TOKEN = 'https://www.strava.com/oauth/token'
const STRAVA_DEAUTHORIZE = 'https://www.strava.com/oauth/deauthorize'

/** Falha nas rotas de token do Strava, com o status e o corpo para saber o motivo */
export class StravaTokenError extends Error {
  constructor(message: string, readonly status: number, readonly body: string) {
    super(message)
    this.name = 'StravaTokenError'
  }
}

/**
 * O app do Strava tem um limite de atletas conectados ao mesmo tempo. Quando ele está cheio,
 * a troca do código responde 403 "Limit of connected athletes exceeded".
 */
export function isAthleteLimitError(err: unknown): boolean {
  return (
    err instanceof StravaTokenError &&
    err.status === 403 &&
    /limit of connected athletes|limit exceeded/i.test(err.body)
  )
}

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
    throw new StravaTokenError(`Strava token exchange failed: ${res.status} ${text}`, res.status, text)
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
    throw new StravaTokenError(`Strava token refresh failed: ${res.status} ${text}`, res.status, text)
  }
  return res.json()
}

/**
 * Tira a autorização do app no Strava, liberando a vaga do atleta no limite de conectados.
 * Só apagar os tokens do nosso banco não libera: o Strava continua contando o atleta.
 * Revogar invalida todos os tokens do atleta neste app. Token vencido é renovado antes,
 * porque o deauthorize exige um token válido. 401 quer dizer que já não há autorização
 * (o atleta tirou pelo próprio Strava), e isso conta como sucesso.
 */
export async function revokeStravaAuthorization(
  tokens: { accessToken: string; refreshToken: string | null; expiresAt: Date | null },
  now: Date = new Date()
): Promise<void> {
  let accessToken = tokens.accessToken
  const expired = !tokens.expiresAt || tokens.expiresAt.getTime() <= now.getTime() + 60_000
  if (expired && tokens.refreshToken) {
    accessToken = (await refreshAccessToken(tokens.refreshToken)).access_token
  }

  const res = await fetch(STRAVA_DEAUTHORIZE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ access_token: accessToken }),
  })
  if (res.ok || res.status === 401) return
  const text = await res.text()
  throw new Error(`Strava deauthorize failed: ${res.status} ${text}`)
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
