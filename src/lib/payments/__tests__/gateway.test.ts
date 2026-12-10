import { describe, it, expect, vi, beforeEach } from 'vitest'
import { randomBytes } from 'node:crypto'

const m = vi.hoisted(() => ({
  cfgFindUnique: vi.fn(),
  cfgFindMany: vi.fn(),
  cfgUpsert: vi.fn(),
  cfgUpdate: vi.fn(),
  companyFindUnique: vi.fn(),
  userFindFirst: vi.fn(),
  payFindMany: vi.fn(),
  payUpdateMany: vi.fn(),
  clientUpdateMany: vi.fn(),
  orderFindUnique: vi.fn(),
  markOrderPaid: vi.fn(),
  client: {
    checkAccess: vi.fn(),
    createWebhook: vi.fn(),
    deleteWebhook: vi.fn(),
    getWebhook: vi.fn(),
    reactivateWebhook: vi.fn(),
    cancelPayment: vi.fn(),
    cancelInstallment: vi.fn(),
    getPayment: vi.fn(),
  },
}))

vi.mock('@/lib/prisma', () => ({
  default: {
    paymentGatewayConfig: {
      findUnique: m.cfgFindUnique,
      findMany: m.cfgFindMany,
      upsert: m.cfgUpsert,
      update: m.cfgUpdate,
    },
    company: { findUnique: m.companyFindUnique },
    user: { findFirst: m.userFindFirst },
    orderPayment: { findMany: m.payFindMany, updateMany: m.payUpdateMany },
    client: { updateMany: m.clientUpdateMany },
    serviceOrder: { findUnique: m.orderFindUnique },
  },
}))
vi.mock('@/lib/orders/mark-paid', () => ({ markOrderPaid: m.markOrderPaid }))
vi.mock('@/lib/asaas/client', () => ({ createAsaasClient: vi.fn(() => m.client) }))
vi.mock('@/lib/asaas/mock', () => ({ mockAsaasClient: vi.fn(() => m.client) }))

import {
  gatewayStatus,
  webhookStateFrom,
  connectGatewayKey,
  disconnectGatewayKey,
  reactivateGatewayWebhook,
  checkAllGatewayWebhooks,
  companyWebhookToken,
  GatewayNotEnabledError,
  GatewayInputError,
} from '../gateway'
import { encryptSecret, decryptSecret } from '@/lib/crypto/secrets'

const API_KEY = '$aact_prod_SEGREDO_1234'

function row(over: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    companyId: 'co1',
    enabled: true,
    apiKeyEncrypted: null,
    apiKeyLast4: null,
    webhookTokenEncrypted: null,
    asaasWebhookId: null,
    maxInstallments: 1,
    connectedAt: null,
    webhookState: null,
    webhookCheckedAt: null,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  process.env.ASAAS_WEBHOOK_BASE_URL = 'https://app.test/'
  delete process.env.ASAAS_MOCK
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.companyFindUnique.mockResolvedValue({ email: 'empresa@test.com' })
  m.userFindFirst.mockResolvedValue(null)
  m.cfgUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => row(data))
  m.client.checkAccess.mockResolvedValue(undefined)
  m.client.createWebhook.mockResolvedValue({ id: 'wh_new' })
  m.client.deleteWebhook.mockResolvedValue(undefined)
  m.payFindMany.mockResolvedValue([])
  m.payUpdateMany.mockResolvedValue({ count: 1 })
  m.clientUpdateMany.mockResolvedValue({ count: 0 })
})

const charge = (over: Record<string, unknown>) => ({
  companyId: 'co1',
  status: 'PENDING',
  method: 'PIX',
  value: 80,
  installmentCount: 1,
  asaasInstallmentId: null,
  ...over,
})
const pendingCharges = [
  charge({ id: 'op1', orderId: 'o1', asaasPaymentId: 'pay_1', openForOrderId: 'o1' }),
  charge({ id: 'op2', orderId: 'o2', asaasPaymentId: 'pay_2', asaasInstallmentId: 'ins_2', openForOrderId: 'o2' }),
]

describe('gatewayStatus', () => {
  it('calcula a situação', () => {
    expect(gatewayStatus(null)).toBe('DESLIGADO')
    expect(gatewayStatus({ enabled: true, apiKeyEncrypted: null, asaasWebhookId: null })).toBe('AGUARDANDO_CHAVE')
    expect(gatewayStatus({ enabled: true, apiKeyEncrypted: 'x', asaasWebhookId: 'w' })).toBe('ATIVO')
    expect(gatewayStatus({ enabled: false, apiKeyEncrypted: 'x', asaasWebhookId: 'w' })).toBe('DESLIGADO')
  })
})

describe('webhookStateFrom', () => {
  it('mapeia o webhook do Asaas', () => {
    expect(webhookStateFrom(null)).toBe('REMOVIDO')
    expect(webhookStateFrom({ enabled: true, interrupted: true })).toBe('PAUSADO')
    expect(webhookStateFrom({ enabled: false, interrupted: false })).toBe('PAUSADO')
    expect(webhookStateFrom({ enabled: true, interrupted: false })).toBe('OK')
  })
})

describe('connectGatewayKey', () => {
  it('rejeita empresa não liberada sem chamar o Asaas', async () => {
    m.cfgFindUnique.mockResolvedValue(null)
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toBeInstanceOf(GatewayNotEnabledError)
    m.cfgFindUnique.mockResolvedValue(row({ enabled: false }))
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toBeInstanceOf(GatewayNotEnabledError)
    expect(m.client.checkAccess).not.toHaveBeenCalled()
  })

  it('chave inválida não grava nada', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    m.client.checkAccess.mockRejectedValue(new Error('401'))
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toThrow()
    expect(m.client.createWebhook).not.toHaveBeenCalled()
    expect(m.cfgUpdate).not.toHaveBeenCalled()
    expect(m.cfgUpsert).not.toHaveBeenCalled()
  })

  it('falha ao criar o webhook não grava nada', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    m.client.createWebhook.mockRejectedValue(new Error('500'))
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toThrow()
    expect(m.cfgUpdate).not.toHaveBeenCalled()
  })

  it('sucesso: webhook com a URL certa, segredos cifrados e retorno sem a chave', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    const view = await connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 3 })
    const arg = m.client.createWebhook.mock.calls[0][0]
    expect(arg.url).toBe('https://app.test/api/webhooks/asaas/empresa/co1')
    expect(arg.email).toBe('empresa@test.com')
    expect(arg.authToken).toMatch(/^[0-9a-f]{64}$/)
    const data = m.cfgUpdate.mock.calls[0][0].data
    expect(data.apiKeyEncrypted).not.toContain(API_KEY)
    expect(decryptSecret(data.apiKeyEncrypted)).toBe(API_KEY)
    expect(decryptSecret(data.webhookTokenEncrypted)).toBe(arg.authToken)
    expect(data.apiKeyLast4).toBe('1234')
    expect(data.asaasWebhookId).toBe('wh_new')
    expect(data.maxInstallments).toBe(3)
    expect(data.webhookState).toBe('OK')
    expect(data.connectedAt).toBeInstanceOf(Date)
    const json = JSON.stringify(view)
    expect(json).not.toContain(API_KEY)
    expect(json).not.toContain(arg.authToken)
    expect(view.status).toBe('ATIVO')
    expect(m.client.deleteWebhook).not.toHaveBeenCalled()
  })

  it('apaga o webhook anterior só depois de gravar; falha ao apagar não quebra', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ asaasWebhookId: 'wh_old' }))
    m.client.deleteWebhook.mockRejectedValue(new Error('boom'))
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).resolves.toBeTruthy()
    expect(m.client.deleteWebhook).toHaveBeenCalledWith('wh_old')
  })

  it('sem e-mail da empresa usa o do admin; sem nenhum, rejeita sem chamar o Asaas', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    m.companyFindUnique.mockResolvedValue({ email: '' })
    m.userFindFirst.mockResolvedValue({ email: 'admin@test.com' })
    await connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })
    expect(m.client.createWebhook.mock.calls[0][0].email).toBe('admin@test.com')

    vi.clearAllMocks()
    m.cfgFindUnique.mockResolvedValue(row())
    m.companyFindUnique.mockResolvedValue({ email: '' })
    m.userFindFirst.mockResolvedValue(null)
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toThrow(
      'Cadastre o e-mail da empresa antes de conectar o Asaas'
    )
    expect(m.client.checkAccess).not.toHaveBeenCalled()
  })

  it('exige URL base', async () => {
    delete process.env.ASAAS_WEBHOOK_BASE_URL
    delete process.env.AUTH_URL
    m.cfgFindUnique.mockResolvedValue(row())
    await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })).rejects.toThrow(
      'Defina AUTH_URL ou ASAAS_WEBHOOK_BASE_URL para registrar o webhook'
    )
  })

  it('maxInstallments fora de 1..12 rejeita', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    for (const n of [13, 0, 1.5]) {
      await expect(connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: n })).rejects.toBeInstanceOf(GatewayInputError)
      await expect(connectGatewayKey('co1', { maxInstallments: n })).rejects.toBeInstanceOf(GatewayInputError)
    }
    expect(m.client.checkAccess).not.toHaveBeenCalled()
  })

  it('sem apiKey só atualiza as parcelas', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ apiKeyEncrypted: 'x', asaasWebhookId: 'w' }))
    await connectGatewayKey('co1', { maxInstallments: 6 })
    expect(m.cfgUpdate.mock.calls[0][0].data).toEqual({ maxInstallments: 6 })
    expect(m.client.checkAccess).not.toHaveBeenCalled()
  })
})

describe('disconnectGatewayKey', () => {
  it('apaga o webhook e limpa os segredos', async () => {
    m.cfgFindUnique.mockResolvedValue(
      row({ apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wh1', webhookTokenEncrypted: encryptSecret('t') })
    )
    const view = await disconnectGatewayKey('co1')
    expect(m.client.deleteWebhook).toHaveBeenCalledWith('wh1')
    const data = m.cfgUpdate.mock.calls[0][0].data
    expect(data).toMatchObject({ apiKeyEncrypted: null, webhookTokenEncrypted: null, asaasWebhookId: null, apiKeyLast4: null })
    expect(view.status).toBe('AGUARDANDO_CHAVE')
  })
})

describe('cobranças abertas ao tirar ou trocar a chave', () => {
  it('desconectar limpa a chave antes e cancela as cobranças pendentes com a chave antiga', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wh1' }))
    m.payFindMany.mockResolvedValue(pendingCharges)
    m.client.cancelPayment.mockRejectedValue(new Error('asaas fora'))
    await disconnectGatewayKey('co1')
    expect(m.payFindMany).toHaveBeenCalledWith({ where: { companyId: 'co1', status: 'PENDING' } })
    expect(m.client.cancelPayment).toHaveBeenCalledWith('pay_1')
    expect(m.client.cancelInstallment).toHaveBeenCalledWith('ins_2')
    expect(m.payUpdateMany).toHaveBeenCalledWith({
      where: { id: 'op1', status: 'PENDING' },
      data: { status: 'CANCELED', openForOrderId: null },
    })
    expect(m.payUpdateMany).toHaveBeenCalledTimes(2)
    // A chave sai primeiro: nenhuma cobrança nova usa a chave antiga no meio do caminho
    expect(m.cfgUpdate.mock.invocationCallOrder[0]).toBeLessThan(m.client.cancelPayment.mock.invocationCallOrder[0])
    // Desconectar não mexe no cliente do Asaas (a conta pode voltar)
    expect(m.clientUpdateMany).not.toHaveBeenCalled()
  })

  it('trocar por outra chave cancela as pendentes e esquece os clientes do Asaas', async () => {
    m.cfgFindUnique.mockResolvedValue(
      row({ apiKeyEncrypted: encryptSecret('$aact_prod_ANTIGA_9999'), apiKeyLast4: '9999', asaasWebhookId: 'wh_old' })
    )
    m.payFindMany.mockResolvedValue(pendingCharges)
    await connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })
    expect(m.client.cancelPayment).toHaveBeenCalledWith('pay_1')
    expect(m.payUpdateMany).toHaveBeenCalledTimes(2)
    expect(m.cfgUpdate.mock.invocationCallOrder[0]).toBeLessThan(m.client.cancelPayment.mock.invocationCallOrder[0])
    expect(m.cfgUpdate.mock.invocationCallOrder[0]).toBeLessThan(m.clientUpdateMany.mock.invocationCallOrder[0])
    expect(m.clientUpdateMany).toHaveBeenCalledWith({
      where: { store: { companyId: 'co1' }, asaasCustomerId: { not: null } },
      data: { asaasCustomerId: null },
    })
  })

  it('desconectar com cobrança já paga no Asaas: baixa a OS por ela em vez de cancelar', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wh1' }))
    m.payFindMany.mockResolvedValue([pendingCharges[0]])
    m.client.cancelPayment.mockRejectedValue(Object.assign(new Error('recebida'), { status: 400 }))
    m.client.getPayment.mockResolvedValue({ id: 'pay_1', value: 80, status: 'RECEIVED', billingType: 'PIX', confirmedDate: '2026-12-09' })
    const db = { order: { status: 'FINISHED', totalAmount: 80, paymentMethod: null as string | null }, row: { ...pendingCharges[0] } }
    m.orderFindUnique.mockImplementation(async () => ({ ...db.order }))
    const txUpdateMany = vi.fn(async ({ where, data }: { where: { status: string }; data: Record<string, unknown> }) => {
      if (db.row.status !== where.status) return { count: 0 }
      Object.assign(db.row, data)
      return { count: 1 }
    })
    m.markOrderPaid.mockImplementation(async (_id: string, opts: { method: string; onPaid: (tx: unknown) => Promise<void> }) => {
      db.order = { ...db.order, status: 'PAID', paymentMethod: opts.method }
      await opts.onPaid({ orderPayment: { updateMany: txUpdateMany } })
      return { changed: true }
    })
    await disconnectGatewayKey('co1')
    expect(m.client.getPayment).toHaveBeenCalledWith('pay_1')
    expect(db.order.status).toBe('PAID')
    expect(db.row).toMatchObject({ status: 'PAID', paidValue: 80, openForOrderId: null, alert: null })
    expect(m.payUpdateMany).not.toHaveBeenCalled()
  })

  it('reenviar a mesma chave não cancela nada', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wh_old' }))
    m.payFindMany.mockResolvedValue(pendingCharges)
    await connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })
    expect(m.payUpdateMany).not.toHaveBeenCalled()
    expect(m.clientUpdateMany).not.toHaveBeenCalled()
  })

  it('primeira chave não cancela nada', async () => {
    m.cfgFindUnique.mockResolvedValue(row())
    await connectGatewayKey('co1', { apiKey: API_KEY, maxInstallments: 1 })
    expect(m.payFindMany).not.toHaveBeenCalled()
    expect(m.clientUpdateMany).not.toHaveBeenCalled()
  })
})

describe('companyWebhookToken', () => {
  it('devolve o token decifrado', async () => {
    m.cfgFindUnique.mockResolvedValue(row({ webhookTokenEncrypted: encryptSecret('tok') }))
    expect(await companyWebhookToken('co1')).toBe('tok')
    m.cfgFindUnique.mockResolvedValue(row())
    expect(await companyWebhookToken('co1')).toBeNull()
  })
})

describe('reactivateGatewayWebhook', () => {
  const keyed = (state: string) =>
    row({ apiKeyEncrypted: encryptSecret(API_KEY), apiKeyLast4: '1234', asaasWebhookId: 'wh1', webhookState: state })

  it('PAUSADO reativa sem criar outro', async () => {
    m.cfgFindUnique.mockResolvedValue(keyed('PAUSADO'))
    m.client.getWebhook.mockResolvedValue({ enabled: true, interrupted: false })
    await reactivateGatewayWebhook('co1')
    expect(m.client.reactivateWebhook).toHaveBeenCalledWith('wh1')
    expect(m.client.createWebhook).not.toHaveBeenCalled()
  })

  it('REMOVIDO cria webhook novo com token novo cifrado', async () => {
    m.cfgFindUnique.mockResolvedValue(keyed('REMOVIDO'))
    m.client.getWebhook.mockResolvedValue({ enabled: true, interrupted: false })
    await reactivateGatewayWebhook('co1')
    expect(m.client.reactivateWebhook).not.toHaveBeenCalled()
    const token = m.client.createWebhook.mock.calls[0][0].authToken
    const data = m.cfgUpdate.mock.calls[0][0].data
    expect(data.asaasWebhookId).toBe('wh_new')
    expect(data.webhookTokenEncrypted).not.toContain(token)
    expect(decryptSecret(data.webhookTokenEncrypted)).toBe(token)
  })
})

describe('checkAllGatewayWebhooks', () => {
  it('erro de uma empresa não impede as outras', async () => {
    const a = row({ companyId: 'a', apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wa' })
    const b = row({ companyId: 'b', apiKeyEncrypted: encryptSecret(API_KEY), asaasWebhookId: 'wb' })
    m.cfgFindMany.mockResolvedValue([a, b])
    m.cfgFindUnique.mockImplementation(async ({ where }: { where: { companyId: string } }) => (where.companyId === 'a' ? a : b))
    m.client.getWebhook.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce({ enabled: true, interrupted: true })
    const res = await checkAllGatewayWebhooks()
    expect(m.client.getWebhook).toHaveBeenCalledTimes(2)
    expect(res).toEqual({ checked: 1, paused: 1 })
    expect(m.cfgUpdate).toHaveBeenCalledTimes(1)
  })
})
