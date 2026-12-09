import { describe, it, expect } from 'vitest'
import { createSubscriptionSchema } from '../subscription'

describe('createSubscriptionSchema: ciclo', () => {
  const base = { monthlyValue: 99.9, dueDay: 10, billingType: 'UNDEFINED' as const }

  it('aceita os quatro ciclos', () => {
    for (const cycle of ['MONTHLY', 'QUARTERLY', 'SEMIANNUALLY', 'YEARLY']) {
      expect(createSubscriptionSchema.parse({ ...base, cycle }).cycle).toBe(cycle)
    }
  })

  it('sem ciclo, assume mensal', () => {
    expect(createSubscriptionSchema.parse(base).cycle).toBe('MONTHLY')
  })

  it('recusa outros ciclos do Asaas', () => {
    expect(createSubscriptionSchema.safeParse({ ...base, cycle: 'WEEKLY' }).success).toBe(false)
  })
})
