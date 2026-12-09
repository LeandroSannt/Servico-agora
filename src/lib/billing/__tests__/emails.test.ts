import { describe, expect, it } from 'vitest'
import { billingRecipients, finalWarningEmail, needsFinalWarning, overdueEmail } from '../emails'

describe('e-mails de cobrança', () => {
  it('destinatários: e-mail da empresa + admins ativos, sem repetir', () => {
    expect(billingRecipients({ email: 'Contato@Loja.com' }, [
      { email: 'contato@loja.com', isActive: true }, { email: 'ana@loja.com', isActive: true }, { email: 'ex@loja.com', isActive: false },
    ])).toEqual(['contato@loja.com', 'ana@loja.com'])
  })
  it('aviso final: de 2 dias antes até a véspera do bloqueio', () => {
    expect(needsFinalWarning('2026-12-18', '2026-12-15')).toBe(false)
    expect(needsFinalWarning('2026-12-18', '2026-12-16')).toBe(true)
    expect(needsFinalWarning('2026-12-18', '2026-12-17')).toBe(true)
    expect(needsFinalWarning('2026-12-18', '2026-12-18')).toBe(false)
  })
  it('e-mail de atraso traz valor, datas em formato brasileiro e o link', () => {
    const { subject, html } = overdueEmail({ companyName: 'Bike Sul', value: 199.9, dueDate: '2026-12-10', blockDate: '2026-12-18', invoiceUrl: 'https://asaas.com/i/abc' })
    expect(subject).toBe('Fatura em atraso - Serviço Agora')
    for (const s of ['Bike Sul', 'R$ 199,90', '10/12/2026', '18/12/2026', 'https://asaas.com/i/abc']) expect(html).toContain(s)
  })
  it('assunto do aviso final traz DD/MM', () => {
    expect(finalWarningEmail({ companyName: 'x', value: 1, dueDate: '2026-12-10', blockDate: '2026-12-18', invoiceUrl: null }).subject)
      .toBe('Seu acesso será bloqueado em 18/12 - Serviço Agora')
  })
  it('nome da empresa com HTML é escapado', () => {
    expect(overdueEmail({ companyName: '<b>x</b>', value: 1, dueDate: '2026-12-10', blockDate: '2026-12-18', invoiceUrl: null }).html).not.toContain('<b>x</b>')
  })
})
