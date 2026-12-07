import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-utils'
import { ensureStravaToken } from '@/lib/strava/ensure-token'
import { fetchAthleteGear } from '@/lib/strava/api'
import prisma from '@/lib/prisma'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth()
  if (error) return error

  const { id } = await params

  const client = await prisma.client.findUnique({
    where: { id },
    select: { id: true, stravaAthleteId: true },
  })

  if (!client) {
    return NextResponse.json({ error: 'Cliente não encontrado' }, { status: 404 })
  }

  if (!client.stravaAthleteId) {
    return NextResponse.json({ gear: [], connected: false })
  }

  const tokenResult = await ensureStravaToken(client.id)
  if (!tokenResult) {
    return NextResponse.json({ gear: [], connected: false })
  }

  try {
    const gear = await fetchAthleteGear(tokenResult.accessToken)
    return NextResponse.json({
      connected: true,
      gear: gear.map((g) => ({
        id: g.id,
        name: g.name,
        distance: g.distance,
        distanceKm: Math.round(g.distance / 1000),
        brandName: g.brand_name,
        modelName: g.model_name,
        retired: g.retired,
        primary: g.primary,
      })),
    })
  } catch (err) {
    console.error('Failed to fetch Strava gear for client', id, err)
    return NextResponse.json({ gear: [], connected: false, error: 'Falha ao buscar dados do Strava' })
  }
}
