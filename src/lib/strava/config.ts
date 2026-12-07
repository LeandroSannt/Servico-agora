export function stravaConfig() {
  const clientId = process.env.STRAVA_CLIENT_ID
  const clientSecret = process.env.STRAVA_CLIENT_SECRET
  const redirectUri = process.env.STRAVA_REDIRECT_URI

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET or STRAVA_REDIRECT_URI env vars')
  }

  return { clientId, clientSecret, redirectUri }
}

export function stravaAuthUrl(state: string): string {
  const { clientId, redirectUri } = stravaConfig()
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'read,activity:read_all,profile:read_all',
    state,
  })
  return `https://www.strava.com/oauth/authorize?${params}`
}
