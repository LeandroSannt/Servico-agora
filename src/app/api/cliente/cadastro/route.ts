import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { createClientSession } from '@/lib/strava/session'
import { hashPassword } from '@/lib/strava/password'
import { signupSchema, samePhone, createRateLimiter } from '@/lib/strava/client-signup'

// Rota pública que cria cadastro: no máximo 10 tentativas por hora de cada origem (contam também
// as recusadas, para não servir de consulta de quais emails e telefones já têm cadastro)
const allowAttempt = createRateLimiter(10, 60 * 60 * 1000)

const fail = (error: string, status: number, field?: string) => NextResponse.json({ error, field }, { status })

// POST /api/cliente/cadastro - Autocadastro: cria o cliente na loja escolhida, já com senha, e
// entra no painel. Nunca assume um cadastro que a loja já tem (isso é o "Primeiro acesso").
export async function POST(request: NextRequest) {
  const origin = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local'
  if (!allowAttempt(origin)) {
    return fail('Muitas tentativas de cadastro. Tente de novo mais tarde.', 429)
  }

  const body = await request.json().catch(() => null)
  // Campo isca, invisível no formulário: só robô preenche. Finge sucesso e não grava nada.
  if (body && typeof body.website === 'string' && body.website !== '') {
    return NextResponse.json({ ok: true }, { status: 201 })
  }

  const parsed = signupSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return fail(issue?.message ?? 'Dados inválidos.', 400, String(issue?.path[0] ?? ''))
  }
  const { name, email, phone, password, storeId } = parsed.data

  const store = await prisma.store.findFirst({
    where: { id: storeId, isActive: true, company: { isActive: true } },
    select: { id: true },
  })
  if (!store) return fail('Escolha uma loja válida.', 400, 'storeId')

  // Email identifica o login: não pode repetir em nenhum cadastro
  const emailTaken = await prisma.client.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true },
  })
  if (emailTaken) {
    return fail('Já existe um cadastro com este email. Entre com sua senha ou use "Primeiro acesso".', 409, 'email')
  }

  // Telefone que a loja já tem é de um cliente dela: quem assume esse cadastro é o
  // "Primeiro acesso" (email + telefone), não um cadastro novo por cima
  const samePhoneEnding = await prisma.client.findMany({
    where: { storeId, phone: { endsWith: phone.slice(-4) } },
    select: { phone: true },
  })
  if (samePhoneEnding.some((c) => samePhone(c.phone, phone))) {
    return fail(
      'Este telefone já tem cadastro nesta loja. Use "Primeiro acesso" com o email cadastrado ou peça à loja para conferir seus dados.',
      409,
      'phone'
    )
  }

  const client = await prisma.client.create({
    data: { name, email, phone, storeId, passwordHash: await hashPassword(password) },
    select: { id: true },
  })
  await createClientSession(client.id)
  return NextResponse.json({ ok: true }, { status: 201 })
}
