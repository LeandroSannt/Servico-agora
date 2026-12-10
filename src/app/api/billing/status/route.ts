import { NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth-utils'
import { loadBillingState } from '@/lib/billing/service'
import { todayInSaoPaulo } from '@/lib/billing/dates'

// GET /api/billing/status - Situação de cobrança da empresa do usuário.
// Usa getAuthUser (e não requireAuth) para continuar respondendo quando a empresa está bloqueada.
export async function GET() {
  try {
    const user = await getAuthUser()
    if (!user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    const isCompanyAdmin = user.role === 'COMPANY_ADMIN'
    const today = todayInSaoPaulo(new Date())

    if (user.role === 'SUPER_ADMIN' || !user.companyId) {
      return NextResponse.json({
        situation: 'EM_DIA',
        blocked: false,
        blockReason: null,
        blockDate: null,
        accessGrantedUntil: null,
        today,
        isCompanyAdmin,
        openInvoice: null,
      })
    }

    const state = await loadBillingState(user.companyId)
    return NextResponse.json({
      situation: state.situation,
      blocked: state.blocked,
      blockReason: state.blockReason,
      blockDate: state.blockDate,
      accessGrantedUntil: state.accessGrantedUntil,
      today,
      isCompanyAdmin,
      openInvoice: isCompanyAdmin ? state.openInvoice : null,
    })
  } catch (error) {
    console.error('Erro ao buscar status da assinatura:', error)
    return NextResponse.json({ error: 'Erro ao buscar status da assinatura' }, { status: 500 })
  }
}
