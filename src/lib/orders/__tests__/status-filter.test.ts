import { describe, it, expect } from 'vitest'
import { OPEN_STATUS_FILTER, parseStatusFilter } from '../status-filter'

describe('parseStatusFilter', () => {
  it('sem filtro, não restringe', () => {
    expect(parseStatusFilter(null)).toBeUndefined()
    expect(parseStatusFilter('')).toBeUndefined()
  })

  it('um status vira lista com ele', () => {
    expect(parseStatusFilter('PAUSED')).toEqual(['PAUSED'])
  })

  it('vários status separados por vírgula', () => {
    expect(parseStatusFilter('RECEIVED,IN_PROGRESS')).toEqual(['RECEIVED', 'IN_PROGRESS'])
  })

  it('ignora espaços, repetidos e valores que não são status', () => {
    expect(parseStatusFilter(' RECEIVED , RECEIVED,FOO,PAID ')).toEqual(['RECEIVED', 'PAID'])
  })

  it('só valores inválidos não devolvem nada (nenhuma OS), em vez de mostrar todas', () => {
    expect(parseStatusFilter('FOO')).toEqual([])
  })

  it('o filtro padrão da listagem é Recebido + Em Andamento', () => {
    expect(parseStatusFilter(OPEN_STATUS_FILTER)).toEqual(['RECEIVED', 'IN_PROGRESS'])
  })
})
