import { afterEach, describe, expect, it, vi } from 'vitest'
import { asaasBaseUrl, createAsaasClient } from '../client'

afterEach(() => vi.unstubAllGlobals())

describe('cliente do Asaas', () => {
  it('asaasBaseUrl: sandbox por padrão, produção só quando pedido', () => {
    expect(asaasBaseUrl(undefined)).toBe('https://api-sandbox.asaas.com/v3')
    expect(asaasBaseUrl('sandbox')).toBe('https://api-sandbox.asaas.com/v3')
    expect(asaasBaseUrl('production')).toBe('https://api.asaas.com/v3')
  })

  it('manda a chave no cabeçalho access_token e o ciclo pedido', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'sub_1' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('chave', 'sandbox').createSubscription({
      customer: 'cus_1', billingType: 'UNDEFINED', cycle: 'QUARTERLY', value: 199.9, nextDueDate: '2026-12-10', description: 'x', externalReference: 'co1',
    })
    expect(r).toEqual({ id: 'sub_1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api-sandbox.asaas.com/v3/subscriptions')
    expect(init.headers.access_token).toBe('chave')
    expect(JSON.parse(init.body)).toMatchObject({ cycle: 'QUARTERLY', value: 199.9, nextDueDate: '2026-12-10' })
  })

  it('erro do Asaas vira AsaasError com as descrições, sem a chave na mensagem', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ errors: [{ code: 'invalid_cpfCnpj', description: 'CNPJ inválido' }] }), { status: 400 })))
    const err = await createAsaasClient('chave-secreta', 'sandbox')
      .createCustomer({ name: 'a', cpfCnpj: '1' })
      .catch((e) => e)
    expect(err).toMatchObject({ status: 400, messages: ['CNPJ inválido'] })
    expect(err.message).not.toContain('chave-secreta')
    expect(err.messages.join(' ')).not.toContain('chave-secreta')
  })

  it('resposta 2xx sem id vira AsaasError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })))
    await expect(createAsaasClient('k', 'sandbox').createCustomer({ name: 'a', cpfCnpj: '1' }))
      .rejects.toMatchObject({ name: 'AsaasError', status: 0 })
  })

  it('updateSubscriptionValue envia value e updatePendingPayments', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await createAsaasClient('k', 'sandbox').updateSubscriptionValue('sub_1', 99)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api-sandbox.asaas.com/v3/subscriptions/sub_1')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ value: 99, updatePendingPayments: true })
  })

  it('listSubscriptionPayments segue a paginação', async () => {
    const pay = (id: string) => ({ id, customer: 'c', value: 1, dueDate: '2026-12-10', status: 'PENDING' })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ hasMore: true, data: [pay('a'), pay('b')] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ hasMore: false, data: [pay('c')] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('k', 'sandbox').listSubscriptionPayments('sub_1')
    expect(r.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(fetchMock.mock.calls[1][0]).toContain('offset=2')
  })

  it('listCustomerSubscriptions consulta por cliente e segue a paginação', async () => {
    const sub = (id: string) => ({ id, status: 'ACTIVE', value: 1, nextDueDate: '2026-12-10' })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ hasMore: true, data: [sub('a')] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ hasMore: false, data: [sub('b')] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('k', 'sandbox').listCustomerSubscriptions('cus_1')
    expect(r.map((x) => x.id)).toEqual(['a', 'b'])
    expect(fetchMock.mock.calls[0][0]).toContain('/subscriptions?customer=cus_1&offset=0')
    expect(fetchMock.mock.calls[1][0]).toContain('offset=1')
    expect(fetchMock.mock.calls[0][1].method).toBe('GET')
  })
})

describe('timeout do cliente do Asaas', () => {
  it('manda um AbortSignal na requisição', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await createAsaasClient('k', 'sandbox').cancelSubscription('sub_1')
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })

  it.each(['TimeoutError', 'AbortError'])('%s vira AsaasError status 0, sem a chave na mensagem', async (name) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('The operation was aborted', name)))
    const err = await createAsaasClient('chave-secreta', 'sandbox').cancelSubscription('sub_1').catch((e) => e)
    expect(err).toMatchObject({ name: 'AsaasError', status: 0 })
    expect(err.message).toMatch(/demorou/)
    expect(err.message).not.toContain('chave-secreta')
  })
})
