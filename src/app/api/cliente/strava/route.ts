import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { stravaAuthUrl } from '@/lib/strava/config'

export async function GET() {
  const state = crypto.randomUUID()

  const store = await cookies()
  store.set('strava-oauth-state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600, // 10 min
  })

  return NextResponse.redirect(stravaAuthUrl(state))
}
