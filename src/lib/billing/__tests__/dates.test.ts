import { describe, it, expect, afterEach } from 'vitest'
import { todayInSaoPaulo, nextDueDate, addDays, graceDays } from '../dates'

describe('dates', () => {
  it('todayInSaoPaulo usa o dia de São Paulo, não o UTC', () => {
    expect(todayInSaoPaulo(new Date('2026-12-10T02:30:00Z'))).toBe('2026-12-09')
    expect(todayInSaoPaulo(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-10')
  })
  it('nextDueDate: neste mês se o dia ainda não chegou, senão no próximo', () => {
    expect(nextDueDate(10, '2026-12-09')).toBe('2026-12-10')
    expect(nextDueDate(9, '2026-12-09')).toBe('2027-01-09')
    expect(nextDueDate(5, '2026-12-09')).toBe('2027-01-05')
  })
  it('addDays atravessa mês e ano', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
  })

  describe('graceDays', () => {
    const original = process.env.BILLING_GRACE_DAYS
    afterEach(() => {
      if (original === undefined) delete process.env.BILLING_GRACE_DAYS
      else process.env.BILLING_GRACE_DAYS = original
    })
    it('padrão 7 quando ausente, inválido ou negativo', () => {
      delete process.env.BILLING_GRACE_DAYS
      expect(graceDays()).toBe(7)
      process.env.BILLING_GRACE_DAYS = 'abc'
      expect(graceDays()).toBe(7)
      process.env.BILLING_GRACE_DAYS = '-3'
      expect(graceDays()).toBe(7)
    })
    it('usa o valor da variável quando válido', () => {
      process.env.BILLING_GRACE_DAYS = '10'
      expect(graceDays()).toBe(10)
      process.env.BILLING_GRACE_DAYS = '0'
      expect(graceDays()).toBe(0)
    })
  })
})
