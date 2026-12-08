import type { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'
import { ensureStravaToken } from './ensure-token'
import { fetchAthleteProfile, fetchAthleteActivities } from './api'
import { stravaPhotoUrl } from './profile-photo'
import type { StravaGear, StravaActivity } from './types'

const ONE_DAY_MS = 24 * 60 * 60 * 1000

export interface StravaCacheFields {
  id: string
  stravaCachedAt: Date | null
  stravaCachedGear: Prisma.JsonValue | null
  stravaCachedActivities: Prisma.JsonValue | null
}

export interface StravaSnapshot {
  connected: boolean
  gear: StravaGear[]
  activities: StravaActivity[]
  /** Foto de perfil lida agora do Strava; ausente quando a resposta veio do cache */
  profileUrl?: string | null
}

/**
 * Gear e atividades do cliente com no máximo 1 busca no Strava por dia:
 * cache com menos de 24h é devolvido direto; se a busca falhar, vale o cache antigo.
 */
export async function loadStravaSnapshot(client: StravaCacheFields): Promise<StravaSnapshot> {
  const tokenResult = await ensureStravaToken(client.id)
  if (!tokenResult) return { connected: false, gear: [], activities: [] }

  const cached =
    client.stravaCachedGear && client.stravaCachedActivities
      ? {
          gear: client.stravaCachedGear as unknown as StravaGear[],
          activities: client.stravaCachedActivities as unknown as StravaActivity[],
        }
      : null
  const isFresh = !!client.stravaCachedAt && Date.now() - client.stravaCachedAt.getTime() < ONE_DAY_MS
  if (cached && isFresh) return { connected: true, ...cached }

  try {
    // O perfil do atleta traz as bikes/tênis e a foto na mesma chamada
    const [athlete, activities] = await Promise.all([
      fetchAthleteProfile(tokenResult.accessToken),
      fetchAthleteActivities(tokenResult.accessToken, { per_page: 15 }),
    ])
    const gear = [...(athlete.bikes || []), ...(athlete.shoes || [])]
    const profileUrl = stravaPhotoUrl(athlete.profile)
    await prisma.client.update({
      where: { id: client.id },
      data: {
        stravaCachedAt: new Date(),
        stravaCachedGear: gear as unknown as Prisma.InputJsonValue,
        stravaCachedActivities: activities as unknown as Prisma.InputJsonValue,
        stravaProfileUrl: profileUrl,
      },
    })
    return { connected: true, gear, activities, profileUrl }
  } catch (err) {
    console.error('Failed to fetch Strava data:', err)
    return { connected: true, gear: cached?.gear ?? [], activities: cached?.activities ?? [] }
  }
}
