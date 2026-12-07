import { NextResponse } from 'next/server'
import { clearClientSession } from '@/lib/strava/session'

export async function POST() {
  await clearClientSession()
  return NextResponse.redirect(new URL('/cliente/login', process.env.AUTH_URL || 'http://localhost:3001'), 303)
}
