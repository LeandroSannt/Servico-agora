import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import prisma from '@/lib/prisma'
import { SESSION_MAX_AGE_SECONDS, shouldRenewSession } from './session-policy'

const COOKIE_NAME = 'cliente-session'

export interface ClientSession {
  clientId: string
  /** Quando o token foi emitido (segundos) */
  issuedAt?: number
}

function getSecret() {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET is required')
  return new TextEncoder().encode(secret)
}

export async function createClientSession(clientId: string) {
  const token = await new SignJWT({ clientId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getSecret())

  const store = await cookies()
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
}

/** Sessão do cookie (assinatura e validade conferidas); não confere se o cliente ainda existe. */
export async function getClientSession(): Promise<ClientSession | null> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, getSecret())
    if (typeof payload.clientId !== 'string') return null
    return { clientId: payload.clientId, issuedAt: payload.iat }
  } catch {
    return null
  }
}

/**
 * Id do cliente logado, só se o cadastro ainda existe. É o que as telas de login usam para
 * mandar quem já entrou direto ao painel: sessão de cliente apagado conta como deslogado.
 */
export async function getLoggedClientId(): Promise<string | null> {
  const session = await getClientSession()
  if (!session) return null
  const client = await prisma.client.findUnique({ where: { id: session.clientId }, select: { id: true } })
  return client?.id ?? null
}

/**
 * Reemite a sessão quando ela já tem mais de um dia: os 30 dias contam do último acesso.
 * Só funciona em route handler (é onde o Next deixa gravar cookie).
 */
export async function renewClientSessionIfStale(session: ClientSession) {
  if (shouldRenewSession(session.issuedAt)) await createClientSession(session.clientId)
}

export async function clearClientSession() {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}
