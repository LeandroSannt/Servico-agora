export type StravaLinkOutcome = 'link' | 'in_use' | 'other_account'

/**
 * Cliente já logado conectando o Strava: só vincula conta Strava livre (ou a dele mesmo).
 * `athleteOwnerId` é o cliente que hoje tem essa conta Strava, se houver.
 */
export function decideStravaLink(
  loggedClient: { id: string; stravaAthleteId: number | null },
  athleteId: number,
  athleteOwnerId: string | null
): StravaLinkOutcome {
  if (athleteOwnerId && athleteOwnerId !== loggedClient.id) return 'in_use'
  if (loggedClient.stravaAthleteId && loggedClient.stravaAthleteId !== athleteId) return 'other_account'
  return 'link'
}
