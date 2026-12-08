import { describe, it, expect } from 'vitest'
import { planRecommendations } from '../order-recommendations'

describe('planRecommendations', () => {
  it('grava o texto sem espaços nas pontas para equipamentos da OS', () => {
    expect(planRecommendations({ eq1: '  Pneu traseiro no fim  ' }, ['eq1'])).toEqual({
      save: [{ equipmentId: 'eq1', text: 'Pneu traseiro no fim' }],
      remove: [],
    })
  })

  it('texto vazio remove a recomendação que existia', () => {
    expect(planRecommendations({ eq1: '   ', eq2: '' }, ['eq1', 'eq2'])).toEqual({
      save: [],
      remove: ['eq1', 'eq2'],
    })
  })

  it('ignora equipamento que não está na OS', () => {
    expect(planRecommendations({ outro: 'Trocar cabos' }, ['eq1'])).toEqual({ save: [], remove: [] })
  })

  it('não mexe em equipamento da OS que não veio no envio', () => {
    expect(planRecommendations({ eq1: 'Trocar cabos' }, ['eq1', 'eq2'])).toEqual({
      save: [{ equipmentId: 'eq1', text: 'Trocar cabos' }],
      remove: [],
    })
  })
})
