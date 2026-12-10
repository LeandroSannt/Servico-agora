import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  company: { findUnique: vi.fn() },
  companySubscription: { findUnique: vi.fn(), update: vi.fn(), upsert: vi.fn() },
  subscriptionInvoice: { updateMany: vi.fn() },
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
}))
const asaas = vi.hoisted(() => ({
  cancelSubscription: vi.fn(),
  listCustomerSubscriptions: vi.fn(),
  createSubscription: vi.fn(),
  createCustomer: vi.fn(),
  listSubscriptionPayments: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ default: prismaMock }))
vi.mock('@/lib/asaas/client', () => ({ platformAsaas: () => asaas }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn() }))

import { AsaasError } from '@/lib/asaas/types'
import { cancelSubscription, createSubscription } from '../service'

const row = { id: 's1', companyId: 'c1', asaasSubscriptionId: 'sub_1', asaasCustomerId: 'cus_1', canceledAt: null }

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.companySubscription.findUnique.mockResolvedValue(row)
  prismaMock.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function' ? arg(prismaMock) : Promise.all(arg as Promise<unknown>[])
  )
  prismaMock.companySubscription.update.mockResolvedValue({})
  prismaMock.subscriptionInvoice.updateMany.mockResolvedValue({})
})

describe('cancelSubscription', () => {
  it('cancela no Asaas e marca localmente', async () => {
    asaas.cancelSubscription.mockResolvedValue(undefined)
    await cancelSubscription('c1')
    expect(asaas.cancelSubscription).toHaveBeenCalledWith('sub_1')
    expect(prismaMock.companySubscription.update).toHaveBeenCalledTimes(1)
  })

  it('404 do Asaas (já removida lá) conta como sucesso e conclui o cancelamento local', async () => {
    asaas.cancelSubscription.mockRejectedValue(new AsaasError(404, []))
    await expect(cancelSubscription('c1')).resolves.toBeUndefined()
    expect(prismaMock.companySubscription.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { canceledAt: expect.any(Date), asaasSubscriptionId: null },
    })
    expect(prismaMock.subscriptionInvoice.updateMany).toHaveBeenCalled()
  })

  it('outros erros do Asaas são repropagados e nada é gravado', async () => {
    asaas.cancelSubscription.mockRejectedValue(new AsaasError(500, []))
    await expect(cancelSubscription('c1')).rejects.toMatchObject({ status: 500 })
    expect(prismaMock.companySubscription.update).not.toHaveBeenCalled()
  })
})

describe('createSubscription: adoção', () => {
  const input = { monthlyValue: 100, dueDay: 10, billingType: 'UNDEFINED' as const, cycle: 'YEARLY' as const }

  beforeEach(() => {
    prismaMock.company.findUnique.mockResolvedValue({ id: 'c1', name: 'E', cnpj: '12.345.678/0001-90', email: 'e@x.com' })
    prismaMock.companySubscription.findUnique.mockResolvedValue({ ...row, asaasSubscriptionId: null })
    prismaMock.companySubscription.upsert.mockResolvedValue({ ...row, asaasSubscriptionId: null })
    asaas.createSubscription.mockResolvedValue({ id: 'sub_new' })
    asaas.listSubscriptionPayments.mockResolvedValue([])
  })

  it('adota só assinatura ACTIVE e não excluída', async () => {
    asaas.listCustomerSubscriptions.mockResolvedValue([
      { id: 'sub_del', status: 'ACTIVE', deleted: true, value: 1, nextDueDate: '2026-12-10' },
      { id: 'sub_off', status: 'INACTIVE', value: 1, nextDueDate: '2026-12-10' },
      { id: 'sub_ok', status: 'ACTIVE', deleted: false, value: 1, nextDueDate: '2026-12-10', cycle: 'MONTHLY' },
    ])
    await createSubscription('c1', input)
    expect(asaas.createSubscription).not.toHaveBeenCalled()
    // grava o que o Asaas cobra (mensal, R$ 1), não o pedido (anual, R$ 100)
    expect(prismaMock.companySubscription.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { asaasSubscriptionId: 'sub_ok', canceledAt: null, monthlyValue: 1, cycle: 'MONTHLY' },
    })
  })

  it('se a única ACTIVE foi excluída, cria uma nova', async () => {
    asaas.listCustomerSubscriptions.mockResolvedValue([
      { id: 'sub_del', status: 'ACTIVE', deleted: true, value: 1, nextDueDate: '2026-12-10' },
    ])
    await createSubscription('c1', input)
    expect(asaas.createSubscription).toHaveBeenCalledTimes(1)
    expect(asaas.createSubscription).toHaveBeenCalledWith(expect.objectContaining({ cycle: 'YEARLY', value: 100 }))
  })
})
