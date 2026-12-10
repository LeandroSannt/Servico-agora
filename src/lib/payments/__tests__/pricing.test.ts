import { describe, expect, it } from 'vitest'
import { chargeTotal, feesToPricing, NO_PRICING, type ChargePricing } from '@/lib/payments/labels'

const p = (over: Partial<ChargePricing>): ChargePricing => ({ ...NO_PRICING, ...over })

describe('chargeTotal', () => {
  it('sem taxas cobra o valor da OS', () => {
    expect(chargeTotal(150, 'PIX', 1, NO_PRICING)).toBe(150)
    expect(chargeTotal(150, 'CREDIT_CARD', 3, NO_PRICING)).toBe(150)
  })

  it('Pix leva só a taxa fixa do Pix', () => {
    expect(chargeTotal(150, 'PIX', 1, p({ pixFee: 1.99, cardFeePercent1x: 2.99, cardFeeFixed: 0.49 }))).toBe(151.99)
  })

  it('embute a taxa do cartão para a loja receber o valor cheio', () => {
    const pricing = p({ cardFeePercent1x: 2.99, cardFeeFixed: 0.49 })
    const charged = chargeTotal(100, 'CREDIT_CARD', 1, pricing)
    expect(charged).toBe(103.59)
    expect(charged * (1 - 0.0299) - 0.49).toBeGreaterThanOrEqual(100)
  })

  it('usa a faixa de taxa pelo número de parcelas', () => {
    const pricing = p({ cardFeePercent1x: 1, cardFeePercent2to6: 2, cardFeePercent7to12: 4 })
    expect(chargeTotal(98, 'CREDIT_CARD', 6, pricing)).toBe(100)
    expect(chargeTotal(96, 'CREDIT_CARD', 7, pricing)).toBe(100)
  })

  it('parcelado com taxa percentual e fixa', () => {
    const pricing = p({ cardFeePercent2to6: 3.49, cardFeeFixed: 0.49 })
    expect(chargeTotal(150, 'CREDIT_CARD', 3, pricing)).toBe(155.94)
  })
})

describe('feesToPricing', () => {
  const fees = {
    creditCard: {
      operationValue: 0.49,
      oneInstallmentPercentage: 2.99,
      upToSixInstallmentsPercentage: 3.49,
      upToTwelveInstallmentsPercentage: 3.99,
      discountOneInstallmentPercentage: 1.99,
      discountUpToSixInstallmentsPercentage: 2.49,
      discountUpToTwelveInstallmentsPercentage: 2.99,
      hasValidDiscount: true,
      discountExpiration: '2027-03-09 00:00:00',
    },
    pix: { fixedFeeValue: 1.99, fixedFeeValueWithDiscount: 0.99, discountExpiration: '2027-03-09 00:00:00' },
  }

  it('usa as taxas promocionais enquanto valem', () => {
    expect(feesToPricing(fees, new Date('2026-12-10T12:00:00Z'))).toEqual({
      pixFee: 0.99,
      cardFeePercent1x: 1.99,
      cardFeePercent2to6: 2.49,
      cardFeePercent7to12: 2.99,
      cardFeeFixed: 0.49,
    })
  })

  it('depois do vencimento da promoção volta às taxas normais', () => {
    expect(feesToPricing(fees, new Date('2027-03-10T12:00:00Z'))).toEqual({
      pixFee: 1.99,
      cardFeePercent1x: 2.99,
      cardFeePercent2to6: 3.49,
      cardFeePercent7to12: 3.99,
      cardFeeFixed: 0.49,
    })
  })

  it('sem promoção e Pix sem taxa fixa', () => {
    const r = feesToPricing(
      { creditCard: { ...fees.creditCard, hasValidDiscount: false }, pix: { fixedFeeValue: null } },
      new Date('2026-12-10T12:00:00Z')
    )
    expect(r.pixFee).toBe(0)
    expect(r.cardFeePercent1x).toBe(2.99)
  })
})
