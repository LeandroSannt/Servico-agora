import { beforeEach, describe, expect, it, vi } from 'vitest'

const prismaMock = vi.hoisted(() => ({
  subscriptionInvoice: { findUnique: vi.fn(), update: vi.fn() },
  companySubscription: { findMany: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ default: prismaMock }))
vi.mock('@/lib/asaas/client', () => ({ platformAsaas: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn() }))

import { sendEmail } from '@/lib/email'
import { onInvoiceOverdue, sendFinalWarnings } from '../service'

const sendMock = vi.mocked(sendEmail)
const NOW = new Date('2026-12-16T15:00:00.000Z') // hoje (SP) = 2026-12-16
const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

const company = { name: 'Bike Sul', email: 'contato@loja.com', users: [{ email: 'ana@loja.com', isActive: true }] }

function invoice(over: Record<string, unknown> = {}) {
  return {
    id: 'inv1',
    status: 'OVERDUE',
    value: '199.90',
    dueDate: d('2026-12-10'), // bloqueio = 2026-12-18 (carência 7)
    invoiceUrl: 'https://asaas.com/i/abc',
    asaasSubscriptionId: 'sub_1',
    overdueEmailSentAt: null,
    finalWarningSentAt: null,
    ...over,
  }
}

function sub(over: Record<string, unknown> = {}, invoices = [invoice()]) {
  return {
    id: 's1',
    companyId: 'c1',
    asaasSubscriptionId: 'sub_1',
    canceledAt: null,
    manualBlockedAt: null,
    accessGrantedUntil: null,
    company,
    invoices,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.BILLING_GRACE_DAYS
  sendMock.mockResolvedValue({ success: true, messageId: 'm' })
})

describe('onInvoiceOverdue', () => {
  const load = (s: ReturnType<typeof sub>, inv = s.invoices[0]) =>
    prismaMock.subscriptionInvoice.findUnique.mockResolvedValue({ ...inv, subscription: s })

  it('envia uma vez a todos os destinatários e marca depois do envio', async () => {
    load(sub())
    const order: string[] = []
    sendMock.mockImplementation(async () => (order.push('send'), { success: true, messageId: 'm' }))
    prismaMock.subscriptionInvoice.update.mockImplementation(async () => void order.push('mark'))
    await onInvoiceOverdue('inv1', NOW)
    expect(sendMock).toHaveBeenCalledTimes(1)
    const arg = sendMock.mock.calls[0][0]
    expect(arg.to).toBe('contato@loja.com, ana@loja.com')
    expect(arg.subject).toBe('Fatura em atraso - Serviço Agora')
    expect(arg.html).toContain('18/12/2026')
    expect(prismaMock.subscriptionInvoice.update).toHaveBeenCalledWith({
      where: { id: 'inv1' },
      data: { overdueEmailSentAt: expect.any(Date) },
    })
    expect(order).toEqual(['send', 'mark'])
  })

  it.each([
    ['já enviado', () => sub({}, [invoice({ overdueEmailSentAt: new Date() })])],
    ['assinatura cancelada', () => sub({ canceledAt: new Date() })],
    ['sem asaasSubscriptionId', () => sub({ asaasSubscriptionId: null })],
    ['fatura de assinatura anterior', () => sub({}, [invoice({ asaasSubscriptionId: 'sub_old' })])],
    ['bloqueio manual', () => sub({ manualBlockedAt: new Date() })],
    ['fatura não vencida', () => sub({}, [invoice({ status: 'PAID' })])],
    ['já bloqueada por atraso', () => sub({}, [invoice({ dueDate: d('2026-12-01') })])],
    ['data de bloqueio passada com liberação ativa', () => sub({ accessGrantedUntil: d('2026-12-20') }, [invoice({ dueDate: d('2026-12-01') })])],
  ])('não envia: %s', async (_n, build) => {
    load(build())
    await onInvoiceOverdue('inv1', NOW)
    expect(sendMock).not.toHaveBeenCalled()
    expect(prismaMock.subscriptionInvoice.update).not.toHaveBeenCalled()
  })

  it('fatura inexistente: não faz nada', async () => {
    prismaMock.subscriptionInvoice.findUnique.mockResolvedValue(null)
    await onInvoiceOverdue('x', NOW)
    expect(sendMock).not.toHaveBeenCalled()
  })

  it('se o envio falha, repropaga o erro e não marca', async () => {
    load(sub())
    sendMock.mockRejectedValue(new Error('smtp fora'))
    await expect(onInvoiceOverdue('inv1', NOW)).rejects.toThrow('smtp fora')
    expect(prismaMock.subscriptionInvoice.update).not.toHaveBeenCalled()
  })
})

describe('sendFinalWarnings', () => {
  it('consulta só assinaturas ativas, sem cancelamento nem bloqueio manual', async () => {
    prismaMock.companySubscription.findMany.mockResolvedValue([])
    await sendFinalWarnings(NOW)
    expect(prismaMock.companySubscription.findMany.mock.calls[0][0].where).toMatchObject({
      asaasSubscriptionId: { not: null },
      canceledAt: null,
      manualBlockedAt: null,
    })
  })

  it('um e-mail por empresa, marcando a fatura mais antiga', async () => {
    const old = invoice({ id: 'old', dueDate: d('2026-12-10') })
    const recent = invoice({ id: 'new', dueDate: d('2026-12-12') })
    prismaMock.companySubscription.findMany.mockResolvedValue([sub({}, [old, recent])])
    expect(await sendFinalWarnings(NOW)).toEqual({ sent: 1 })
    expect(sendMock).toHaveBeenCalledTimes(1)
    expect(sendMock.mock.calls[0][0].subject).toBe('Seu acesso será bloqueado em 18/12 - Serviço Agora')
    expect(prismaMock.subscriptionInvoice.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.subscriptionInvoice.update).toHaveBeenCalledWith({
      where: { id: 'old' },
      data: { finalWarningSentAt: expect.any(Date) },
    })
  })

  it.each([
    ['fatura de assinatura anterior', () => sub({}, [invoice({ asaasSubscriptionId: 'sub_old' })])],
    ['liberação manual válida', () => sub({ accessGrantedUntil: d('2026-12-16') })],
    ['bloqueio manual', () => sub({ manualBlockedAt: new Date() })],
    ['assinatura cancelada', () => sub({ canceledAt: new Date(), asaasSubscriptionId: null })],
    ['aviso já enviado', () => sub({}, [invoice({ finalWarningSentAt: new Date() })])],
    ['ainda longe do bloqueio', () => sub({}, [invoice({ dueDate: d('2026-12-14') })])],
    ['já bloqueada', () => sub({}, [invoice({ dueDate: d('2026-12-01') })])],
  ])('pula: %s', async (_n, build) => {
    prismaMock.companySubscription.findMany.mockResolvedValue([build()])
    expect(await sendFinalWarnings(NOW)).toEqual({ sent: 0 })
    expect(sendMock).not.toHaveBeenCalled()
  })

  it('erro em uma empresa não interrompe as outras e só conta sucessos', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    prismaMock.companySubscription.findMany.mockResolvedValue([
      sub({ companyId: 'c1' }, [invoice({ id: 'a' })]),
      sub({ companyId: 'c2' }, [invoice({ id: 'b' })]),
    ])
    sendMock.mockRejectedValueOnce(new Error('falhou')).mockResolvedValueOnce({ success: true, messageId: 'm' })
    expect(await sendFinalWarnings(NOW)).toEqual({ sent: 1 })
    expect(prismaMock.subscriptionInvoice.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.subscriptionInvoice.update.mock.calls[0][0].where).toEqual({ id: 'b' })
    err.mockRestore()
  })
})
