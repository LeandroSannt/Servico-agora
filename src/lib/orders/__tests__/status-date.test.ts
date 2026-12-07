import { describe, it, expect } from 'vitest'
import { statusSinceDate } from '../status-date'

const base = {
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  finishedAt: '2026-12-03T10:00:00.000Z',
  paidAt: '2026-12-04T10:00:00.000Z',
}

describe('statusSinceDate', () => {
  it('prefere statusChangedAt quando gravado', () => {
    expect(
      statusSinceDate({ ...base, status: 'PAID', statusChangedAt: '2026-12-06T10:00:00.000Z' })
    ).toBe('2026-12-06T10:00:00.000Z')
  })

  it('sem o campo, usa a data de pagamento/finalização do status atual', () => {
    expect(statusSinceDate({ ...base, status: 'PAID', statusChangedAt: null })).toBe(base.paidAt)
    expect(statusSinceDate({ ...base, status: 'FINISHED' })).toBe(base.finishedAt)
  })

  it('sem o campo, Recebido usa a criação e os demais a última edição', () => {
    expect(statusSinceDate({ ...base, status: 'RECEIVED' })).toBe(base.createdAt)
    expect(statusSinceDate({ ...base, status: 'IN_PROGRESS' })).toBe(base.updatedAt)
    expect(statusSinceDate({ ...base, status: 'PAUSED', finishedAt: null, paidAt: null })).toBe(base.updatedAt)
  })
})
