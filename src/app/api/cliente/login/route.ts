import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { createClientSession } from '@/lib/strava/session'
import { verifyPassword } from '@/lib/strava/password'

export async function POST(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host')
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  const baseUrl = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL('/', request.url).origin

  const body = await request.formData()
  const email = (body.get('email') as string)?.trim().toLowerCase()
  const password = body.get('password') as string

  if (!email || !password) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=missing_fields`, 303)
  }

  const client = await prisma.client.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  })

  if (!client) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=invalid_credentials`, 303)
  }

  if (!client.passwordHash) {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=no_password`, 303)
  }

  try {
    const valid = await verifyPassword(password, client.passwordHash)
    if (!valid) {
      return NextResponse.redirect(`${baseUrl}/cliente/login?error=invalid_credentials`, 303)
    }
  } catch {
    return NextResponse.redirect(`${baseUrl}/cliente/login?error=server_error`, 303)
  }

  await createClientSession(client.id)
  return NextResponse.redirect(`${baseUrl}/cliente`, 303)
}
