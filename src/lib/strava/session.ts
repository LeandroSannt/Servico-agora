import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'

const COOKIE_NAME = 'cliente-session'
const MAX_AGE = 30 * 24 * 60 * 60 // 30 days

function getSecret() {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET is required')
  return new TextEncoder().encode(secret)
}

export async function createClientSession(clientId: string) {
  const token = await new SignJWT({ clientId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(getSecret())

  const store = await cookies()
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  })
}

export async function getClientSession(): Promise<{ clientId: string } | null> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, getSecret())
    return { clientId: payload.clientId as string }
  } catch {
    return null
  }
}

export async function clearClientSession() {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}
