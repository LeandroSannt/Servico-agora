import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { ChargeError } from '@/lib/payments/order-charge'
import { AsaasError } from '@/lib/asaas/types'

/** Traduz erros das rotas de pagamento da OS em respostas HTTP, sem vazar mensagens do gateway. */
export function paymentErrorResponse(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json({ error: error.issues[0]?.message || 'Dados inválidos' }, { status: 400 })
  }
  if (error instanceof ChargeError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 400 })
  }
  if (error instanceof AsaasError) {
    // A mensagem do Asaas fica só no log
    console.error('Erro do Asaas ao processar pagamento da OS:', error.status, error.message)
    return NextResponse.json({ error: 'Não foi possível gerar a cobrança agora. Tente novamente.' }, { status: 502 })
  }
  console.error('Erro ao processar pagamento da OS:', error instanceof Error ? error.name : 'desconhecido')
  return NextResponse.json({ error: 'Erro ao processar pagamento' }, { status: 500 })
}
