import { NextResponse } from 'next/server'
import { isValidWebhookToken } from '@/lib/billing/webhook'
import { sendFinalWarnings } from '@/lib/billing/service'
import { checkAllGatewayWebhooks } from '@/lib/payments/gateway'

// Rotina diária (agendada fora da aplicação): avisa quem está a 2 dias do bloqueio por atraso.
export async function POST(request: Request) {
  const header = request.headers.get('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!isValidWebhookToken(token, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }
  try {
    const result = await sendFinalWarnings()
    // Confere os webhooks do Asaas das empresas; falha aqui só é registrada, os lembretes já saíram
    try {
      await checkAllGatewayWebhooks()
    } catch (e) {
      console.error('[gateway] falha ao checar webhooks na rotina diária', e instanceof Error ? e.name : e)
    }
    return NextResponse.json(result)
  } catch (e) {
    console.error('[billing] falha na rotina de avisos', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
