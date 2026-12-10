import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NO_PRICING } from '@/lib/payments/labels'

const m = vi.hoisted(() => ({
  orderFind: vi.fn(),
  payFindMany: vi.fn(),
  payFindFirst: vi.fn(),
  payCreate: vi.fn(),
  payUpdateMany: vi.fn(),
  clientUpdate: vi.fn(),
  loadGatewayView: vi.fn(),
  companyAsaasClient: vi.fn(),
  markOrderPaid: vi.fn(),
  asaas: {
    createCustomer: vi.fn(),
    createPayment: vi.fn(),
    getPixQrCode: vi.fn(),
    cancelPayment: vi.fn(),
    cancelInstallment: vi.fn(),
    getPayment: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    serviceOrder: { findUnique: m.orderFind },
    orderPayment: { findMany: m.payFindMany, findFirst: m.payFindFirst, create: m.payCreate, updateMany: m.payUpdateMany },
    client: { update: m.clientUpdate },
  },
}))
vi.mock('@/lib/payments/gateway', () => ({
  loadGatewayView: m.loadGatewayView,
  companyAsaasClient: m.companyAsaasClient,
}))
vi.mock('@/lib/orders/mark-paid', () => ({ markOrderPaid: m.markOrderPaid }))

import {
  paymentBlockState,
  createOrderCharge,
  cancelOpenCharge,
  installmentValue,
  dueDateFrom,
  ChargeError,
} from '../order-charge'

const VALID_CPF = '529.982.247-25'

function order(over: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    orderNumber: '0042',
    status: 'FINISHED',
    isVipOrder: false,
    totalAmount: 80,
    paidAt: null,
    paymentMethod: null,
    passPaymentCosts: true,
    store: { name: 'Loja Centro', companyId: 'c1' },
    client: { id: 'cl1', name: 'Ana', document: VALID_CPF, asaasCustomerId: 'cus_1' },
    ...over,
  }
}

function pay(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    companyId: 'c1',
    orderId: 'o1',
    method: 'PIX',
    status: 'PENDING',
    value: 80,
    installmentCount: 1,
    asaasPaymentId: 'pay_1',
    asaasInstallmentId: null,
    openForOrderId: 'o1',
    invoiceUrl: 'https://asaas/i/1',
    pixPayload: 'PAYLOAD',
    pixImage: 'IMG',
    pixExpiresAt: new Date('2099-12-31T23:59:59Z'),
    paidAt: null,
    alert: null,
    ...over,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.orderFind.mockResolvedValue(order())
  m.payFindMany.mockResolvedValue([])
  m.payFindFirst.mockResolvedValue(null)
  m.loadGatewayView.mockResolvedValue({ status: 'ATIVO', maxInstallments: 3, pricing: NO_PRICING })
  m.companyAsaasClient.mockResolvedValue(m.asaas)
  m.asaas.createCustomer.mockResolvedValue({ id: 'cus_new' })
  m.asaas.createPayment.mockResolvedValue({ id: 'pay_new', installment: null, invoiceUrl: 'https://asaas/i/new' })
  m.asaas.getPixQrCode.mockResolvedValue({ encodedImage: 'IMG', payload: 'PAYLOAD', expirationDate: '2026-12-12 23:59:59' })
  m.payCreate.mockImplementation(async ({ data }) => pay({ id: 'p_new', ...data }))
  m.payUpdateMany.mockResolvedValue({ count: 1 })
})

describe('paymentBlockState', () => {
  it('OS em andamento não está disponível', async () => {
    m.orderFind.mockResolvedValue(order({ status: 'IN_PROGRESS' }))
    const s = await paymentBlockState('o1')
    expect(s.available).toBe(false)
    expect(s.reason).toBe('NAO_FINALIZADA')
  })

  it('VIP, sem valor e gateway inativo', async () => {
    m.orderFind.mockResolvedValue(order({ isVipOrder: true }))
    expect((await paymentBlockState('o1')).reason).toBe('VIP')
    m.orderFind.mockResolvedValue(order({ totalAmount: 0 }))
    expect((await paymentBlockState('o1')).reason).toBe('SEM_VALOR')
    m.orderFind.mockResolvedValue(order())
    m.loadGatewayView.mockResolvedValue({ status: 'AGUARDANDO_CHAVE', maxInstallments: 3, pricing: NO_PRICING })
    expect((await paymentBlockState('o1')).reason).toBe('GATEWAY_INATIVO')
  })

  it('OS paga: PAGA com dados do pagamento e alertas', async () => {
    const paidAt = new Date('2026-12-09T10:00:00Z')
    m.orderFind.mockResolvedValue(order({ status: 'PAID', paidAt, paymentMethod: 'MANUAL' }))
    m.payFindMany.mockResolvedValue([pay({ openForOrderId: null, status: 'PAID', alert: 'DUPLICIDADE' }), pay({ id: 'p2', openForOrderId: null })])
    const s = await paymentBlockState('o1')
    expect(s.available).toBe(false)
    expect(s.reason).toBe('PAGA')
    expect(s.paid).toEqual({ paidAt: paidAt.toISOString(), method: 'MANUAL' })
    expect(s.alerts).toEqual(['DUPLICIDADE'])
  })

  it('disponível devolve cobrança aberta e se precisa de documento', async () => {
    m.orderFind.mockResolvedValue(order({ client: { id: 'cl1', name: 'Ana', document: null, asaasCustomerId: null } }))
    m.payFindMany.mockResolvedValue([pay({ installmentCount: 1 })])
    const s = await paymentBlockState('o1')
    expect(s.available).toBe(true)
    expect(s.reason).toBeNull()
    expect(s.needsDocument).toBe(true)
    expect(s.maxInstallments).toBe(3)
    expect(s.charge?.pixPayload).toBe('PAYLOAD')
  })

  it('OS reaberta com cobrança já paga: PAGA com os dados da cobrança', async () => {
    const paidAt = new Date('2026-12-08T15:00:00Z')
    m.payFindMany.mockResolvedValue([pay({ status: 'PAID', openForOrderId: null, method: 'CREDIT_CARD', paidAt })])
    const s = await paymentBlockState('o1')
    expect(s.available).toBe(false)
    expect(s.reason).toBe('PAGA')
    expect(s.paid).toEqual({ paidAt: paidAt.toISOString(), method: 'CARTAO_ONLINE' })
  })

  it('total mudou: cancela a cobrança aberta e devolve charge null', async () => {
    m.orderFind.mockResolvedValue(order({ totalAmount: 105.9 }))
    m.payFindMany.mockResolvedValue([pay({ value: 80 })])
    const s = await paymentBlockState('o1')
    expect(s.charge).toBeNull()
    expect(m.asaas.cancelPayment).toHaveBeenCalledWith('pay_1')
    expect(m.payUpdateMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'PENDING' }, data: { status: 'CANCELED', openForOrderId: null } })
  })
})

describe('createOrderCharge', () => {
  const noDoc = () =>
    m.orderFind.mockResolvedValue(order({ client: { id: 'cl1', name: 'Ana', document: null, asaasCustomerId: null } }))

  it('sem documento: DOCUMENTO_INVALIDO', async () => {
    noDoc()
    await expect(createOrderCharge('o1', { method: 'PIX' })).rejects.toMatchObject({ code: 'DOCUMENTO_INVALIDO' })
  })

  it('documento inválido: nada é chamado nem gravado', async () => {
    noDoc()
    const err = await createOrderCharge('o1', { method: 'PIX', document: '111.111.111-11' }).catch((e) => e)
    expect(err).toBeInstanceOf(ChargeError)
    expect(err.code).toBe('DOCUMENTO_INVALIDO')
    expect(err.message).toBe('CPF ou CNPJ inválido')
    expect(m.asaas.createCustomer).not.toHaveBeenCalled()
    expect(m.asaas.createPayment).not.toHaveBeenCalled()
    expect(m.clientUpdate).not.toHaveBeenCalled()
  })

  it('OS indisponível: INDISPONIVEL', async () => {
    m.orderFind.mockResolvedValue(order({ status: 'IN_PROGRESS' }))
    const err = await createOrderCharge('o1', { method: 'PIX' }).catch((e) => e)
    expect(err.code).toBe('INDISPONIVEL')
    expect(err.message).toBe('Pagamento online indisponível para esta OS')
  })

  it('documento inválido no cadastro: pede de novo e grava o informado por cima', async () => {
    m.orderFind.mockResolvedValue(order({ client: { id: 'cl1', name: 'Ana', document: '123', asaasCustomerId: null } }))
    await createOrderCharge('o1', { method: 'PIX', document: VALID_CPF })
    expect(m.asaas.createCustomer).toHaveBeenCalledWith(expect.objectContaining({ cpfCnpj: '52998224725' }))
    expect(m.clientUpdate).toHaveBeenCalledWith({
      where: { id: 'cl1' },
      data: { document: '52998224725', asaasCustomerId: 'cus_new' },
    })
  })

  it('Pix: cria cliente Asaas, grava documento e cobrança', async () => {
    noDoc()
    const v = await createOrderCharge('o1', { method: 'PIX', document: VALID_CPF })
    expect(m.asaas.createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ana', cpfCnpj: '52998224725' }))
    expect(m.clientUpdate).toHaveBeenCalledWith({
      where: { id: 'cl1' },
      data: { document: '52998224725', asaasCustomerId: 'cus_new' },
    })
    const arg = m.asaas.createPayment.mock.calls[0][0]
    expect(arg).toMatchObject({
      customer: 'cus_new',
      billingType: 'PIX',
      value: 80,
      externalReference: 'o1',
      description: 'OS Nº 0042 - Loja Centro',
    })
    expect(arg.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(m.payCreate.mock.calls[0][0].data).toMatchObject({
      companyId: 'c1',
      orderId: 'o1',
      method: 'PIX',
      value: 80,
      pixPayload: 'PAYLOAD',
      openForOrderId: 'o1',
      asaasPaymentId: 'pay_new',
    })
    expect(v.pixPayload).toBe('PAYLOAD')
  })

  it('cartão com taxa repassada: cobra o valor calculado e guarda o valor da OS', async () => {
    m.loadGatewayView.mockResolvedValue({
      status: 'ATIVO',
      maxInstallments: 3,
      pricing: { ...NO_PRICING, cardFeePercent2to6: 3.49, cardFeeFixed: 0.49 },
    })
    m.asaas.createPayment.mockResolvedValue({ id: 'pay_c1', installment: 'ins_1', invoiceUrl: 'u' })
    const s = await paymentBlockState('o1')
    // 80 com 3,49% + R$ 0,49 embutidos = 83,41 (a loja recebe pelo menos 80)
    expect(s.options.card[2]).toEqual({ installments: 3, total: 83.41, installmentValue: 27.8 })
    expect(s.options.pix).toBe(80)
    await createOrderCharge('o1', { method: 'CREDIT_CARD', installments: 3 })
    expect(m.asaas.createPayment.mock.calls[0][0]).toMatchObject({ installmentCount: 3, totalValue: 83.41 })
    expect(m.payCreate.mock.calls[0][0].data).toMatchObject({ value: 83.41, baseValue: 80 })
  })

  it('OS finalizada sem repasse: cobra só o valor da OS mesmo com taxas lidas', async () => {
    m.loadGatewayView.mockResolvedValue({
      status: 'ATIVO',
      maxInstallments: 3,
      pricing: { ...NO_PRICING, pixFee: 1.99, cardFeePercent2to6: 3.49 },
    })
    m.orderFind.mockResolvedValue(order({ passPaymentCosts: false }))
    const s = await paymentBlockState('o1')
    expect(s.options.pix).toBe(80)
    expect(s.options.card[2]).toEqual({ installments: 3, total: 80, installmentValue: 26.66 })
  })

  it('repasse mudou depois da cobrança: cancela a aberta', async () => {
    m.loadGatewayView.mockResolvedValue({
      status: 'ATIVO',
      maxInstallments: 3,
      pricing: { ...NO_PRICING, cardFeePercent2to6: 5.66 },
    })
    m.orderFind.mockResolvedValue(order({ passPaymentCosts: false }))
    m.payFindMany.mockResolvedValue([pay({ method: 'CREDIT_CARD', installmentCount: 3, value: 84.8, baseValue: 80 })])
    const s = await paymentBlockState('o1')
    expect(s.charge).toBeNull()
  })

  it('cobrança com taxa embutida não é tratada como valor da OS alterado', async () => {
    m.loadGatewayView.mockResolvedValue({
      status: 'ATIVO',
      maxInstallments: 3,
      pricing: { ...NO_PRICING, pixFee: 8.38 },
    })
    m.payFindMany.mockResolvedValue([pay({ value: 88.38, baseValue: 80 })])
    const s = await paymentBlockState('o1')
    expect(s.charge?.value).toBe(88.38)
    expect(m.asaas.cancelPayment).not.toHaveBeenCalled()
  })

  it('cliente já cadastrado no Asaas não é recriado nem tem documento sobrescrito', async () => {
    await createOrderCharge('o1', { method: 'PIX', document: '000' })
    expect(m.asaas.createCustomer).not.toHaveBeenCalled()
    expect(m.clientUpdate).not.toHaveBeenCalled()
    expect(m.asaas.createPayment.mock.calls[0][0].customer).toBe('cus_1')
  })

  it('segunda chamada igual devolve a cobrança aberta sem criar outra', async () => {
    m.payFindMany.mockResolvedValue([pay()])
    const v = await createOrderCharge('o1', { method: 'PIX' })
    expect(v.id).toBe('p1')
    expect(m.asaas.createPayment).not.toHaveBeenCalled()
  })

  it('criação concorrente (P2002): devolve a vencedora e cancela a recém criada', async () => {
    m.payCreate.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }))
    m.payFindFirst.mockResolvedValue(pay({ id: 'winner' }))
    const v = await createOrderCharge('o1', { method: 'PIX' })
    expect(v.id).toBe('winner')
    expect(m.asaas.cancelPayment).toHaveBeenCalledWith('pay_new')
  })

  it('troca Pix por cartão 3x: cancela antes de criar, com totalValue', async () => {
    m.payFindMany.mockResolvedValue([pay()])
    m.asaas.createPayment.mockResolvedValue({ id: 'pay_c1', installment: 'ins_1', invoiceUrl: 'u' })
    const v = await createOrderCharge('o1', { method: 'CREDIT_CARD', installments: 3 })
    const cancelOrder = m.asaas.cancelPayment.mock.invocationCallOrder[0]
    expect(cancelOrder).toBeLessThan(m.asaas.createPayment.mock.invocationCallOrder[0])
    const arg = m.asaas.createPayment.mock.calls[0][0]
    expect(arg).toMatchObject({ billingType: 'CREDIT_CARD', installmentCount: 3, totalValue: 80 })
    expect(arg.value).toBeUndefined()
    expect(m.asaas.getPixQrCode).not.toHaveBeenCalled()
    expect(m.payCreate.mock.calls[0][0].data).toMatchObject({ asaasInstallmentId: 'ins_1', installmentCount: 3 })
    expect(v.installmentValue).toBe(26.66)
  })

  it('OS com cobrança já paga (reaberta) não gera outra: INDISPONIVEL', async () => {
    m.payFindMany.mockResolvedValue([pay({ status: 'PAID', openForOrderId: null, paidAt: new Date() })])
    const err = await createOrderCharge('o1', { method: 'PIX' }).catch((e) => e)
    expect(err.code).toBe('INDISPONIVEL')
    expect(m.asaas.createPayment).not.toHaveBeenCalled()
  })

  it('Pix aberto já expirado não é reaproveitado: fecha e gera outro', async () => {
    m.payFindMany.mockResolvedValue([pay({ pixExpiresAt: new Date(Date.now() - 60_000) })])
    const v = await createOrderCharge('o1', { method: 'PIX' })
    expect(m.asaas.cancelPayment).toHaveBeenCalledWith('pay_1')
    expect(m.payUpdateMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'PENDING' }, data: { status: 'CANCELED', openForOrderId: null } })
    expect(m.asaas.createPayment).toHaveBeenCalledTimes(1)
    expect(v.id).toBe('p_new')
  })

  it('troca de forma com a cobrança antiga já paga no Asaas: baixa a OS por ela e não cria outra', async () => {
    m.payFindMany.mockResolvedValue([pay()])
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'RECEIVED', billingType: 'PIX', confirmedDate: '2026-12-09' })
    const tx = { orderPayment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } }
    m.markOrderPaid.mockImplementation(async (_id: string, opts: { onPaid: (t: unknown) => Promise<void> }) => {
      await opts.onPaid(tx)
      return { changed: true }
    })
    const err = await createOrderCharge('o1', { method: 'CREDIT_CARD', installments: 2 }).catch((e) => e)
    expect(err.code).toBe('INDISPONIVEL')
    expect(m.markOrderPaid).toHaveBeenCalledWith('o1', expect.objectContaining({ method: 'PIX_ONLINE' }))
    expect(tx.orderPayment.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'p1', status: 'PENDING' },
      data: { status: 'PAID', openForOrderId: null, paidValue: 80, alert: null },
    })
    expect(m.asaas.createPayment).not.toHaveBeenCalled()
  })

  it('parcelas acima do máximo: PARCELAS_INVALIDAS', async () => {
    const err = await createOrderCharge('o1', { method: 'CREDIT_CARD', installments: 5 }).catch((e) => e)
    expect(err.code).toBe('PARCELAS_INVALIDAS')
    expect(err.message).toBe('Número de parcelas inválido')
    expect(m.asaas.createPayment).not.toHaveBeenCalled()
  })

  it('falha do Asaas propaga e não grava cobrança', async () => {
    m.asaas.createPayment.mockRejectedValue(new Error('asaas fora'))
    await expect(createOrderCharge('o1', { method: 'PIX' })).rejects.toThrow('asaas fora')
    expect(m.payCreate).not.toHaveBeenCalled()
  })
})

describe('cancelOpenCharge', () => {
  it('usa cancelInstallment quando há parcelamento', async () => {
    m.payFindFirst.mockResolvedValue(pay({ asaasInstallmentId: 'ins_1' }))
    await cancelOpenCharge('o1')
    expect(m.asaas.cancelInstallment).toHaveBeenCalledWith('ins_1')
    expect(m.payUpdateMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'PENDING' }, data: { status: 'CANCELED', openForOrderId: null } })
  })

  it('erro do Asaas é só logado e a cobrança local é cancelada', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }))
    await expect(cancelOpenCharge('o1')).resolves.toBeUndefined()
    expect(m.payUpdateMany).toHaveBeenCalled()
  })

  it('baixa manual com a cobrança já paga no Asaas: grava a cobrança como PAID sem baixar de novo', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.orderFind.mockResolvedValue(order({ status: 'PAID', paidAt: new Date(), paymentMethod: 'MANUAL' }))
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'CONFIRMED', billingType: 'PIX', confirmedDate: '2026-12-09' })
    await cancelOpenCharge('o1')
    expect(m.asaas.getPayment).toHaveBeenCalledWith('pay_1')
    expect(m.payUpdateMany).toHaveBeenCalledWith({
      where: { id: 'p1', status: 'PENDING' },
      data: {
        status: 'PAID',
        openForOrderId: null,
        paidValue: 80,
        paidAt: new Date('2026-12-09T12:00:00-03:00'),
        alert: null,
      },
    })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('OS já paga por outra cobrança online e a aberta também foi paga: DUPLICIDADE', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.orderFind.mockResolvedValue(order({ status: 'PAID', paidAt: new Date(), paymentMethod: 'PIX_ONLINE' }))
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'RECEIVED', billingType: 'PIX' })
    await cancelOpenCharge('o1')
    expect(m.payUpdateMany).toHaveBeenCalledTimes(1)
    expect(m.payUpdateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'p1', status: 'PENDING' },
      data: { status: 'DUPLICATE', alert: 'DUPLICIDADE', openForOrderId: null },
    })
    expect(m.markOrderPaid).not.toHaveBeenCalled()
  })

  it('cobrança mudada por outro no meio (count 0): fica como o outro deixou', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.orderFind.mockResolvedValue(order({ status: 'PAID', paidAt: new Date(), paymentMethod: 'MANUAL' }))
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'RECEIVED', billingType: 'PIX' })
    m.payUpdateMany.mockResolvedValue({ count: 0 })
    await expect(cancelOpenCharge('o1')).resolves.toBeUndefined()
    expect(m.payUpdateMany).toHaveBeenCalledTimes(1)
  })

  it('OS aberta e a cobrança mudou dentro da baixa (count 0): desfaz a baixa e não regrava', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 400 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'RECEIVED', billingType: 'PIX' })
    const tx = { orderPayment: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) } }
    m.markOrderPaid.mockImplementation(async (_id: string, opts: { onPaid: (t: unknown) => Promise<void> }) => {
      await opts.onPaid(tx)
      return { changed: true }
    })
    await expect(cancelOpenCharge('o1')).resolves.toBeUndefined()
    expect(tx.orderPayment.updateMany).toHaveBeenCalledTimes(1)
    expect(m.payUpdateMany).not.toHaveBeenCalled()
  })

  it('cancelamento falhou e a cobrança não foi paga: cancela local', async () => {
    m.payFindFirst.mockResolvedValue(pay())
    m.asaas.cancelPayment.mockRejectedValue(Object.assign(new Error('x'), { status: 500 }))
    m.asaas.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'PENDING', billingType: 'PIX' })
    await cancelOpenCharge('o1')
    expect(m.payUpdateMany).toHaveBeenCalledWith({ where: { id: 'p1', status: 'PENDING' }, data: { status: 'CANCELED', openForOrderId: null } })
  })

  it('sem cobrança aberta não faz nada', async () => {
    await cancelOpenCharge('o1')
    expect(m.asaas.cancelPayment).not.toHaveBeenCalled()
  })
})

describe('puras', () => {
  it('installmentValue arredonda para baixo em centavos', () => {
    expect(installmentValue(100, 3)).toBe(33.33)
    expect(installmentValue(80, 1)).toBe(80)
  })

  it('dueDateFrom usa America/Sao_Paulo + 3 dias', () => {
    // 01:00 UTC de 10/12 ainda é 09/12 em São Paulo
    expect(dueDateFrom(new Date('2026-12-10T01:00:00Z'))).toBe('2026-12-12')
    expect(dueDateFrom(new Date('2026-12-30T12:00:00Z'))).toBe('2027-01-02')
  })
})
