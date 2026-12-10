import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(),
  loadGatewayView: vi.fn(),
  connectGatewayKey: vi.fn(),
  disconnectGatewayKey: vi.fn(),
  setGatewayEnabled: vi.fn(),
  checkGatewayWebhook: vi.fn(),
  reactivateGatewayWebhook: vi.fn(),
}))
vi.mock('@/lib/auth-utils', () => ({ requireRoles: mocks.requireRoles }))
vi.mock('@/lib/payments/gateway', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payments/gateway')>('@/lib/payments/gateway')
  return {
    ...actual,
    loadGatewayView: mocks.loadGatewayView,
    connectGatewayKey: mocks.connectGatewayKey,
    disconnectGatewayKey: mocks.disconnectGatewayKey,
    setGatewayEnabled: mocks.setGatewayEnabled,
    checkGatewayWebhook: mocks.checkGatewayWebhook,
    reactivateGatewayWebhook: mocks.reactivateGatewayWebhook,
  }
})

import { NextRequest, NextResponse } from 'next/server'
import { GatewayNotEnabledError } from '@/lib/payments/gateway'
import { AsaasError } from '@/lib/asaas/types'
import { GET, PUT } from '../route'
import { POST as webhookPOST } from '../webhook/route'
import { PATCH } from '../../../admin/companies/[id]/gateway/route'

const view = {
  status: 'ATIVO',
  enabled: true,
  apiKeyLast4: '1234',
  maxInstallments: 3,
  connectedAt: null,
  webhookState: 'OK',
  webhookCheckedAt: null,
}

const asUser = (role: string, companyId: string | null = 'c1') =>
  mocks.requireRoles.mockResolvedValue({ user: { id: 'u1', role, companyId }, error: null })

const json = (method: string, url: string, body?: unknown) =>
  new NextRequest(url, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.loadGatewayView.mockResolvedValue(view)
  mocks.connectGatewayKey.mockResolvedValue(view)
  mocks.reactivateGatewayWebhook.mockResolvedValue(view)
  mocks.checkGatewayWebhook.mockResolvedValue(view)
})

describe('/api/payments/gateway', () => {
  it('COMPANY_ADMIN com ?companyId= de outra empresa usa a própria', async () => {
    asUser('COMPANY_ADMIN', 'c1')
    const res = await GET(json('GET', 'http://localhost/api/payments/gateway?companyId=outra'))
    expect(res.status).toBe(200)
    expect(mocks.loadGatewayView).toHaveBeenCalledWith('c1')
  })

  it('SUPER_ADMIN escolhe a empresa por ?companyId=', async () => {
    asUser('SUPER_ADMIN', null)
    await GET(json('GET', 'http://localhost/api/payments/gateway?companyId=c9'))
    expect(mocks.loadGatewayView).toHaveBeenCalledWith('c9')
  })

  it('GET devolve apiKeyLast4 e nenhum campo com a chave', async () => {
    asUser('COMPANY_ADMIN')
    const body = await (await GET(json('GET', 'http://localhost/api/payments/gateway'))).json()
    expect(body.apiKeyLast4).toBe('1234')
    expect(Object.keys(body).some((k) => /encrypted|token/i.test(k) || k === 'apiKey')).toBe(false)
  })

  it('PUT com empresa não liberada responde 403 com a mensagem', async () => {
    asUser('COMPANY_ADMIN')
    mocks.connectGatewayKey.mockRejectedValue(new GatewayNotEnabledError())
    const res = await PUT(json('PUT', 'http://localhost/api/payments/gateway', { maxInstallments: 3 }))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('Pagamento pelo gateway não liberado para esta empresa')
  })

  it('PUT com erro do Asaas responde 400 com a mensagem', async () => {
    asUser('COMPANY_ADMIN')
    mocks.connectGatewayKey.mockRejectedValue(new AsaasError(401, ['Chave inválida']))
    const res = await PUT(json('PUT', 'http://localhost/api/payments/gateway', { apiKey: 'x', maxInstallments: 3 }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('Chave inválida')
  })

  it('PUT repassa a chave e as parcelas ao serviço', async () => {
    asUser('COMPANY_ADMIN')
    const res = await PUT(json('PUT', 'http://localhost/api/payments/gateway', { apiKey: 'k', maxInstallments: 6 }))
    expect(res.status).toBe(200)
    expect(mocks.connectGatewayKey).toHaveBeenCalledWith('c1', { apiKey: 'k', maxInstallments: 6 })
  })

  it('sem permissão devolve o erro do requireRoles', async () => {
    mocks.requireRoles.mockResolvedValue({ user: null, error: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }) })
    const res = await GET(json('GET', 'http://localhost/api/payments/gateway'))
    expect(res.status).toBe(403)
  })
})

describe('/api/payments/gateway/webhook', () => {
  it('reactivate chama reactivateGatewayWebhook da empresa do usuário', async () => {
    asUser('COMPANY_ADMIN', 'c1')
    const res = await webhookPOST(json('POST', 'http://localhost/api/payments/gateway/webhook?companyId=outra', { action: 'reactivate' }))
    expect(res.status).toBe(200)
    expect(mocks.reactivateGatewayWebhook).toHaveBeenCalledWith('c1')
  })

  it('ação desconhecida responde 400', async () => {
    asUser('COMPANY_ADMIN')
    const res = await webhookPOST(json('POST', 'http://localhost/api/payments/gateway/webhook', { action: 'apagar' }))
    expect(res.status).toBe(400)
    expect(mocks.reactivateGatewayWebhook).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/admin/companies/[id]/gateway', () => {
  const params = { params: Promise.resolve({ id: 'c1' }) }

  it('COMPANY_ADMIN recebe 403 e nada é alterado', async () => {
    mocks.requireRoles.mockResolvedValue({ user: null, error: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }) })
    const res = await PATCH(json('PATCH', 'http://localhost/api/admin/companies/c1/gateway', { enabled: true }), params)
    expect(res.status).toBe(403)
    expect(mocks.requireRoles).toHaveBeenCalledWith(['SUPER_ADMIN'])
    expect(mocks.setGatewayEnabled).not.toHaveBeenCalled()
  })

  it('SUPER_ADMIN liga o gateway e recebe o status', async () => {
    asUser('SUPER_ADMIN', null)
    mocks.setGatewayEnabled.mockResolvedValue('AGUARDANDO_CHAVE')
    const res = await PATCH(json('PATCH', 'http://localhost/api/admin/companies/c1/gateway', { enabled: true }), params)
    expect(await res.json()).toEqual({ status: 'AGUARDANDO_CHAVE' })
    expect(mocks.setGatewayEnabled).toHaveBeenCalledWith('c1', true)
  })

  it('corpo inválido responde 400', async () => {
    asUser('SUPER_ADMIN', null)
    const res = await PATCH(json('PATCH', 'http://localhost/api/admin/companies/c1/gateway', { enabled: 'sim' }), params)
    expect(res.status).toBe(400)
  })
})
