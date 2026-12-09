import { NextResponse } from 'next/server'
import { isValidWebhookToken } from '@/lib/billing/webhook'
import { sendFinalWarnings } from '@/lib/billing/service'

// Rotina diária (agendada fora da aplicação): avisa quem está a 2 dias do bloqueio por atraso.
export async function POST(request: Request) {
  const header = request.headers.get('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!isValidWebhookToken(token, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }
  try {
    return NextResponse.json(await sendFinalWarnings())
  } catch (e) {
    console.error('[billing] falha na rotina de avisos', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
