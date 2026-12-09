import { describe, it, expect } from 'vitest'
import { PICKUP_SOON_MS, pickupState, decidePickupChange, pagedSegments, toDateTimeInputValue, formatPickup } from '@/lib/orders/pickup'

const now = new Date('2026-12-09T15:00:00.000Z')
const at = (ms: number) => new Date(now.getTime() + ms).toISOString()

describe('pickupState', () => {
  it('limiar de "próxima" é 2 horas', () => {
    expect(PICKUP_SOON_MS).toBe(2 * 60 * 60 * 1000)
  })

  it('sem previsão: sem alerta', () => {
    expect(pickupState({ status: 'RECEIVED', pickupAt: null }, now)).toBe('none')
    expect(pickupState({ status: 'RECEIVED' }, now)).toBe('none')
  })

  it('OS paga: sem alerta mesmo vencida', () => {
    expect(pickupState({ status: 'PAID', pickupAt: at(-1) }, now)).toBe('none')
  })

  it('mais de 2h à frente: agendada', () => {
    expect(pickupState({ status: 'IN_PROGRESS', pickupAt: at(PICKUP_SOON_MS + 1) }, now)).toBe('scheduled')
  })

  it('faltando exatamente 2h: próxima', () => {
    expect(pickupState({ status: 'IN_PROGRESS', pickupAt: at(PICKUP_SOON_MS) }, now)).toBe('soon')
  })

  it('no instante previsto ainda é próxima', () => {
    expect(pickupState({ status: 'RECEIVED', pickupAt: at(0) }, now)).toBe('soon')
  })

  it('1 ms depois do previsto: atrasada (inclusive Finalizada)', () => {
    expect(pickupState({ status: 'FINISHED', pickupAt: at(-1) }, now)).toBe('overdue')
  })

  it('aceita Date além de string', () => {
    expect(pickupState({ status: 'PAUSED', pickupAt: new Date(now.getTime() - 1) }, now)).toBe('overdue')
  })
})

describe('decidePickupChange', () => {
  const d1 = new Date('2026-12-10T13:00:00.000Z')
  const d2 = new Date('2026-12-10T17:00:00.000Z')

  it('primeira definição não pede motivo', () => {
    expect(decidePickupChange(null, d1, undefined)).toEqual({ kind: 'apply', reason: null })
  })

  it('primeira definição ignora motivo em branco', () => {
    expect(decidePickupChange(null, d1, '  ')).toEqual({ kind: 'apply', reason: null })
  })

  it('mesmo horário: nada a fazer', () => {
    expect(decidePickupChange(d1, new Date(d1), 'x')).toEqual({ kind: 'noop' })
  })

  it('alteração sem motivo: erro', () => {
    expect(decidePickupChange(d1, d2, '  ')).toEqual({ kind: 'error', message: 'Informe o motivo da alteração' })
    expect(decidePickupChange(d1, d2, undefined)).toEqual({ kind: 'error', message: 'Informe o motivo da alteração' })
  })

  it('alteração com motivo: aplica com o motivo aparado', () => {
    expect(decidePickupChange(d1, d2, ' Peça atrasou ')).toEqual({ kind: 'apply', reason: 'Peça atrasou' })
  })
})

describe('pagedSegments', () => {
  it('página inteira no primeiro segmento', () => {
    expect(pagedSegments(1, 20, 25)).toEqual({ first: { skip: 0, take: 20 }, second: { skip: 0, take: 0 } })
  })

  it('página que cruza o limite entre os segmentos', () => {
    expect(pagedSegments(2, 20, 25)).toEqual({ first: { skip: 20, take: 5 }, second: { skip: 0, take: 15 } })
  })

  it('página toda no segundo segmento', () => {
    expect(pagedSegments(3, 20, 25)).toEqual({ first: { skip: 25, take: 0 }, second: { skip: 15, take: 20 } })
  })

  it('primeiro segmento vazio', () => {
    expect(pagedSegments(1, 20, 0)).toEqual({ first: { skip: 0, take: 0 }, second: { skip: 0, take: 20 } })
  })

  it('limite exato entre segmentos', () => {
    expect(pagedSegments(2, 20, 20)).toEqual({ first: { skip: 20, take: 0 }, second: { skip: 0, take: 20 } })
  })
})

describe('formatação da previsão (hora local)', () => {
  // Construída em hora local: o teste vale em qualquer fuso
  const d = new Date(2026, 11, 9, 8, 5)

  it('toDateTimeInputValue gera o valor do datetime-local', () => {
    expect(toDateTimeInputValue(d)).toBe('2026-12-09T08:05')
    expect(toDateTimeInputValue(d.toISOString())).toBe('2026-12-09T08:05')
  })

  it('datetime-local ida e volta preserva a hora digitada', () => {
    expect(toDateTimeInputValue(new Date('2026-12-09T08:05').toISOString())).toBe('2026-12-09T08:05')
  })

  it('formatPickup curto e longo', () => {
    expect(formatPickup(d)).toBe('09/12 08:05')
    expect(formatPickup(d, true)).toBe('09/12/2026 08:05')
  })
})
