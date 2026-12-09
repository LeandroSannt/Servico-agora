import { describe, it, expect } from 'vitest'
import { buildReceiptLines, receiptSubtotal, formatNumberBR } from '../receipt'

describe('buildReceiptLines', () => {
  it('serviço avulso mostra o preço unitário e cobra preço x quantidade', () => {
    const [one, two] = buildReceiptLines([
      { id: 'a', serviceName: 'Limpeza', price: '50', quantity: 1 },
      { id: 'b', serviceName: 'Regulagem', price: 30, quantity: 2 },
    ])
    expect(one).toMatchObject({ detail: '50,00', amount: 50 })
    expect(two).toMatchObject({ detail: '2x 30,00', amount: 60 })
  })

  it('serviço coberto pelo pacote sai como PACOTE e não cobra', () => {
    const [line] = buildReceiptLines([
      { id: 'a', serviceName: 'Lavagem', price: 40, quantity: 1, packageUsage: { quantity: 1 } },
    ])
    expect(line).toMatchObject({ detail: 'PACOTE', amount: 0 })
  })

  it('pacote parcial cobra só o que excede', () => {
    const [line] = buildReceiptLines([
      { id: 'a', serviceName: 'Lavagem', price: 40, quantity: 3, packageUsage: { quantity: 1 } },
    ])
    expect(line).toMatchObject({ detail: '2x 40,00 + 1 PACOTE', amount: 80 })
  })

  it('serviço não cobrado sai como NÃO COBRADO e vale 0', () => {
    const [one, two] = buildReceiptLines([
      { id: 'a', serviceName: 'Calibragem', price: 20, quantity: 1, notCharged: true },
      { id: 'b', serviceName: 'Lavagem', price: 40, quantity: 3, notCharged: true, packageUsage: { quantity: 1 } },
    ])
    expect(one).toMatchObject({ detail: 'NÃO COBRADO', amount: 0 })
    expect(two).toMatchObject({ detail: '2x NÃO COBRADO + 1 PACOTE', amount: 0 })
  })

  it('serviço traz os equipamentos em que foi feito', () => {
    const [withEq, without] = buildReceiptLines([
      {
        id: 'a',
        serviceName: 'Revisão',
        price: 250,
        quantity: 2,
        equipments: [{ equipment: { id: 'e1', name: 'BMC' } }, { equipment: { id: 'e2', name: 'Canyon' } }],
      },
      { id: 'b', serviceName: 'Selante', price: 50, quantity: 1 },
    ])
    expect(withEq.equipments).toEqual(['BMC', 'Canyon'])
    expect(without.equipments).toEqual([])
  })

  it('produto traz os equipamentos para os quais foi vendido', () => {
    const [, withEq, without] = buildReceiptLines(
      [{ id: 'a', serviceName: 'Revisão', price: 250, quantity: 1 }],
      [
        {
          id: 'p1',
          name: 'Pneu',
          quantity: 2,
          unitPrice: 650,
          equipments: [{ equipment: { id: 'e1', name: 'BMC' } }, { equipment: { id: 'e2', name: 'Canyon' } }],
        },
        { id: 'p2', name: 'Câmara', quantity: 1, unitPrice: 40 },
      ]
    )
    expect(withEq).toMatchObject({ key: 'p-p1', equipments: ['BMC', 'Canyon'] })
    expect(without.equipments).toEqual([])
  })

  it('produtos entram depois dos serviços', () => {
    const lines = buildReceiptLines(
      [{ id: 'a', serviceName: 'Limpeza', price: 50, quantity: 1 }],
      [{ id: 'p', name: 'Pneu', quantity: 2, unitPrice: '650' }]
    )
    expect(lines.map((l) => l.key)).toEqual(['s-a', 'p-p'])
    expect(lines[1]).toMatchObject({ detail: '2x 650,00', amount: 1300 })
    expect(receiptSubtotal(lines)).toBe(1350)
  })
})

describe('buildReceiptLines com hideValues (Funcionário)', () => {
  it('a coluna do meio mostra só a quantidade, sem preço', () => {
    const lines = buildReceiptLines(
      [
        { id: 'a', serviceName: 'Limpeza', price: 50, quantity: 1 },
        { id: 'b', serviceName: 'Revisão', price: 80, quantity: 3, packageUsage: { quantity: 1 } },
        { id: 'c', serviceName: 'Troca', price: 30, quantity: 2, packageUsage: { quantity: 2 } },
      ],
      [{ id: 'p', name: 'Pneu', quantity: 2, unitPrice: '650' }],
      { hideValues: true }
    )
    expect(lines.map((l) => l.detail)).toEqual(['1x', '2x + 1 PACOTE', '2x PACOTE', '2x'])
    expect(lines.some((l) => /\d,\d{2}/.test(l.detail))).toBe(false)
  })
})

describe('formatNumberBR', () => {
  it('usa separadores brasileiros e duas casas', () => {
    expect(formatNumberBR(1234.5)).toBe('1.234,50')
  })
})
