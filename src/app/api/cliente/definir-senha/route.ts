import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { hashPassword } from '@/lib/strava/password'

export async function POST(request: NextRequest) {
  const forwardedHost = request.headers.get('x-forwarded-host')
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  const baseUrl = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL('/', request.url).origin
  const redirectBase = `${baseUrl}/cliente/definir-senha`

  const body = await request.formData()
  const email = (body.get('email') as string)?.trim().toLowerCase()
  const phone = (body.get('phone') as string)?.replace(/\D/g, '')
  const password = body.get('password') as string
  const confirmPassword = body.get('confirmPassword') as string

  if (!email || !phone || !password || !confirmPassword) {
    return NextResponse.redirect(`${redirectBase}?error=missing_fields`, 303)
  }

  if (password.length < 6) {
    return NextResponse.redirect(`${redirectBase}?error=weak_password`, 303)
  }

  if (password !== confirmPassword) {
    return NextResponse.redirect(`${redirectBase}?error=mismatch`, 303)
  }

  const clients = await prisma.client.findMany({
    where: { email: { equals: email, mode: 'insensitive' } },
  })

  const client = clients.find(
    (c) => c.phone.replace(/\D/g, '') === phone
  )

  if (!client) {
    return NextResponse.redirect(`${redirectBase}?error=not_found`, 303)
  }

  if (client.passwordHash) {
    return NextResponse.redirect(`${redirectBase}?error=already_set`, 303)
  }

  try {
    const hashed = await hashPassword(password)
    await prisma.client.update({
      where: { id: client.id },
      data: { passwordHash: hashed },
    })
  } catch {
    return NextResponse.redirect(`${redirectBase}?error=server_error`, 303)
  }

  return NextResponse.redirect(`${redirectBase}?success=1`, 303)
}
