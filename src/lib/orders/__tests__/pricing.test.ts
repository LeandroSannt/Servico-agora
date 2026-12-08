import { describe, it, expect } from 'vitest'
import {
  applyDiscount,
  discountAmount,
  formatDiscountPercent,
  normalizeDiscount,
  storedOrderSubtotal,
} from '../pricing'

describe('normalizeDiscount', () => {
  it('limita entre 0 e 100 e arredonda a 2 casas', () => {
    expect(normalizeDiscount(10)).toBe(10)
    expect(normalizeDiscount('12.345')).toBe(12.35)
    expect(normalizeDiscount(150)).toBe(100)
    expect(normalizeDiscount(-5)).toBe(0)
    expect(normalizeDiscount('abc')).toBe(0)
    expect(normalizeDiscount(null)).toBe(0)
  })
})

describe('applyDiscount / discountAmount', () => {
  it('aplica o percentual sobre o subtotal, em centavos', () => {
    expect(applyDiscount(200, 10)).toBe(180)
    expect(applyDiscount(99.99, 15)).toBe(84.99)
    expect(discountAmount(99.99, 15)).toBe(15)
  })

  it('sem desconto devolve o subtotal; 100% zera', () => {
    expect(applyDiscount(150, 0)).toBe(150)
    expect(applyDiscount(150, 100)).toBe(0)
    expect(discountAmount(150, 0)).toBe(0)
  })
})

describe('formatDiscountPercent', () => {
  it('formata em pt-BR', () => {
    expect(formatDiscountPercent('10.00')).toBe('10%')
    expect(formatDiscountPercent(12.5)).toBe('12,5%')
  })
})

describe('storedOrderSubtotal', () => {
  it('soma itens gravados e produtos, ignorando os não cobrados', () => {
    expect(
      storedOrderSubtotal(
        [
          { price: '50', quantity: 2 },
          { price: '0', quantity: 1 }, // coberto por pacote
          { price: '80', quantity: 1, notCharged: true },
        ],
        [{ unitPrice: '10.5', quantity: 2 }]
      )
    ).toBe(121)
  })
})
