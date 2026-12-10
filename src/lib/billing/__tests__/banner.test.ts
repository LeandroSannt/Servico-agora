import { describe, it, expect } from 'vitest'
import { formatBillingDate, overdueBannerText, suspendedMessage } from '../banner'

describe('formatBillingDate', () => {
  it('formata sem deslocar o dia', () => {
    expect(formatBillingDate('2026-12-01')).toBe('01/12/2026')
    expect(formatBillingDate('2027-01-31')).toBe('31/01/2027')
  })
})

describe('overdueBannerText', () => {
  const base = { situation: 'ATRASADA', blocked: false, blockDate: '2026-12-15', isCompanyAdmin: true }
  it('mostra para COMPANY_ADMIN com fatura atrasada', () => {
    expect(overdueBannerText(base)).toBe('Fatura em atraso. O acesso será bloqueado em 15/12/2026.')
  })
  it('não mostra para outros perfis, em dia ou bloqueada', () => {
    expect(overdueBannerText({ ...base, isCompanyAdmin: false })).toBeNull()
    expect(overdueBannerText({ ...base, situation: 'EM_DIA' })).toBeNull()
    expect(overdueBannerText({ ...base, blocked: true })).toBeNull()
    expect(overdueBannerText({ ...base, blockDate: null })).toBeNull()
  })
  it('data de bloqueio no futuro mantém o texto normal', () => {
    expect(overdueBannerText({ ...base, today: '2026-12-10', accessGrantedUntil: '2026-12-20' })).toBe(
      'Fatura em atraso. O acesso será bloqueado em 15/12/2026.'
    )
  })
  it('data de bloqueio já passada: com liberação cita a liberação, sem ela não cita data', () => {
    const past = { ...base, today: '2026-12-16' }
    expect(overdueBannerText({ ...past, accessGrantedUntil: '2026-12-20' })).toBe(
      'Fatura em atraso. Acesso liberado temporariamente até 20/12/2026.'
    )
    expect(overdueBannerText({ ...past, today: '2026-12-15' })).toBe('Fatura em atraso.')
    expect(overdueBannerText({ ...past, accessGrantedUntil: null })).not.toMatch(/\d{2}\/\d{2}\/\d{4}/)
  })
})

describe('suspendedMessage', () => {
  it('orienta cada perfil', () => {
    expect(suspendedMessage(false, 'OVERDUE')).toBe('Fale com o administrador da sua empresa.')
    expect(suspendedMessage(false, 'MANUAL')).toBe('Fale com o administrador da sua empresa.')
    expect(suspendedMessage(true, 'MANUAL')).toBe('Entre em contato com o suporte.')
  })
})
