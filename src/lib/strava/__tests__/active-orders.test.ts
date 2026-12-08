import { describe, it, expect } from 'vitest'
import { isActiveForClient } from '../active-orders'

const now = new Date('2026-12-07T15:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

describe('isActiveForClient', () => {
  it('OS recebida, em andamento ou pausada está sempre ativa', () => {
    for (const status of ['RECEIVED', 'IN_PROGRESS', 'PAUSED']) {
      expect(isActiveForClient({ status, finishedAt: null }, now)).toBe(true)
    }
  })

  it('OS finalizada segue ativa por 7 dias (pronta para retirar)', () => {
    expect(isActiveForClient({ status: 'FINISHED', finishedAt: daysAgo(1) }, now)).toBe(true)
    expect(isActiveForClient({ status: 'FINISHED', finishedAt: daysAgo(6.9) }, now)).toBe(true)
    expect(isActiveForClient({ status: 'FINISHED', finishedAt: daysAgo(7.1) }, now)).toBe(false)
  })

  it('OS finalizada sem data de conclusão não é ativa', () => {
    expect(isActiveForClient({ status: 'FINISHED', finishedAt: null }, now)).toBe(false)
  })

  it('OS paga nunca é ativa', () => {
    expect(isActiveForClient({ status: 'PAID', finishedAt: daysAgo(1) }, now)).toBe(false)
  })
})
