import { NextRequest, NextResponse } from 'next/server'
import { clearClientSession } from '@/lib/strava/session'
import { requestBaseUrl } from '@/lib/strava/request-base-url'

export async function POST(request: NextRequest) {
  await clearClientSession()
  return NextResponse.redirect(`${requestBaseUrl(request)}/cliente/login`, 303)
}
