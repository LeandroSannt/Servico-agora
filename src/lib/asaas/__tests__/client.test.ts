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

describe('cobrança avulsa e webhook da empresa', () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const base = 'https://api-sandbox.asaas.com/v3'

  it('createPayment Pix manda value e não manda installmentCount', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ id: 'pay_1' }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('k', 'sandbox').createPayment({
      customer: 'cus_1', billingType: 'PIX', dueDate: '2026-12-10', description: 'OS 1', externalReference: 'os1', value: 105.9,
    })
    expect(r).toEqual({ id: 'pay_1', installment: null, invoiceUrl: null })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${base}/payments`)
    expect(init.method).toBe('POST')
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({ billingType: 'PIX', value: 105.9 })
    expect(body).not.toHaveProperty('installmentCount')
  })

  it('createPayment cartão 3x manda installmentCount e totalValue, sem value', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ id: 'pay_1', installment: 'ins_1', invoiceUrl: 'u' }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('k', 'sandbox').createPayment({
      customer: 'cus_1', billingType: 'CREDIT_CARD', dueDate: '2026-12-10', description: 'OS 1', externalReference: 'os1',
      installmentCount: 3, totalValue: 300,
    })
    expect(r).toEqual({ id: 'pay_1', installment: 'ins_1', invoiceUrl: 'u' })
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body).toMatchObject({ installmentCount: 3, totalValue: 300 })
    expect(body).not.toHaveProperty('value')
  })

  it('getPixQrCode, getPayment, cancelPayment e cancelInstallment usam as rotas certas', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ok({ encodedImage: 'img', payload: 'p', expirationDate: '2026-12-11 10:00:00' }))
      .mockResolvedValueOnce(ok({ id: 'pay_1', status: 'PENDING' }))
      .mockResolvedValueOnce(ok({ deleted: true, id: 'pay_1' }))
      .mockResolvedValueOnce(ok({ deleted: true, id: 'ins_1' }))
    vi.stubGlobal('fetch', fetchMock)
    const c = createAsaasClient('k', 'sandbox')
    expect(await c.getPixQrCode('pay_1')).toEqual({ encodedImage: 'img', payload: 'p', expirationDate: '2026-12-11 10:00:00' })
    expect((await c.getPayment('pay_1')).id).toBe('pay_1')
    await c.cancelPayment('pay_1')
    await c.cancelInstallment('ins_1')
    expect(fetchMock.mock.calls.map((x) => [x[1].method, x[0]])).toEqual([
      ['GET', `${base}/payments/pay_1/pixQrCode`],
      ['GET', `${base}/payments/pay_1`],
      ['DELETE', `${base}/payments/pay_1`],
      ['DELETE', `${base}/installments/ins_1`],
    ])
  })

  it('checkAccess: 401 vira AsaasError "Chave do Asaas inválida"; sucesso consulta /customers?limit=1', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok({ data: [] })).mockResolvedValueOnce(ok({ errors: [] }, 401))
    vi.stubGlobal('fetch', fetchMock)
    const c = createAsaasClient('chave-secreta', 'sandbox')
    await c.checkAccess()
    expect(fetchMock.mock.calls[0][0]).toBe(`${base}/customers?limit=1`)
    const err = await c.checkAccess().catch((e) => e)
    expect(err).toMatchObject({ name: 'AsaasError', status: 401, messages: ['Chave do Asaas inválida'] })
    expect(JSON.stringify(err.messages)).not.toContain('chave-secreta')
  })

  it('createWebhook manda authToken, apiVersion 3 e os 10 eventos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ id: 'wh_1' }))
    vi.stubGlobal('fetch', fetchMock)
    const r = await createAsaasClient('k', 'sandbox').createWebhook({ url: 'https://x/api/wh', email: 'a@b.c', authToken: 'tok' })
    expect(r).toEqual({ id: 'wh_1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${base}/webhooks`)
    const body = JSON.parse(init.body)
    expect(body).toMatchObject({
      name: 'Serviço Agora - pagamento da OS', url: 'https://x/api/wh', email: 'a@b.c', authToken: 'tok',
      enabled: true, interrupted: false, apiVersion: 3, sendType: 'SEQUENTIALLY',
    })
    expect(body.events).toEqual([
      'PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE',
      'PAYMENT_DELETED', 'PAYMENT_RESTORED', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE',
    ])
  })

  it('deleteWebhook usa DELETE /webhooks/{id}', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ deleted: true }))
    vi.stubGlobal('fetch', fetchMock)
    await createAsaasClient('k', 'sandbox').deleteWebhook('wh_1')
    expect(fetchMock.mock.calls[0][0]).toBe(`${base}/webhooks/wh_1`)
    expect(fetchMock.mock.calls[0][1].method).toBe('DELETE')
  })

  it('getWebhook: 404 vira null, dados voltam iguais, outros erros lançam', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ok({ errors: [] }, 404))
      .mockResolvedValueOnce(ok({ interrupted: true, enabled: true }))
      .mockResolvedValueOnce(ok({ errors: [] }, 500))
    vi.stubGlobal('fetch', fetchMock)
    const c = createAsaasClient('k', 'sandbox')
    expect(await c.getWebhook('wh_1')).toBeNull()
    expect(await c.getWebhook('wh_1')).toEqual({ interrupted: true, enabled: true })
    await expect(c.getWebhook('wh_1')).rejects.toMatchObject({ name: 'AsaasError', status: 500 })
  })

  it('reactivateWebhook faz PUT e depois removeBackoff; falha do removeBackoff não rejeita', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ok({ id: 'wh_1' }))
      .mockResolvedValueOnce(ok({ errors: [{ description: 'sem penalização' }] }, 400))
    vi.stubGlobal('fetch', fetchMock)
    await createAsaasClient('chave-secreta', 'sandbox').reactivateWebhook('wh_1')
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT')
    expect(fetchMock.mock.calls[0][0]).toBe(`${base}/webhooks/wh_1`)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ enabled: true, interrupted: false })
    expect(fetchMock.mock.calls[1][1].method).toBe('POST')
    expect(fetchMock.mock.calls[1][0]).toBe(`${base}/webhooks/wh_1/removeBackoff`)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('chave-secreta')
    warn.mockRestore()
  })

  it('reactivateWebhook: removeBackoff 204 sem corpo funciona; falha do PUT lança', async () => {
    const f1 = vi.fn().mockResolvedValueOnce(ok({ id: 'wh_1' })).mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', f1)
    await createAsaasClient('k', 'sandbox').reactivateWebhook('wh_1')
    expect(f1).toHaveBeenCalledTimes(2)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ok({ errors: [] }, 400)))
    await expect(createAsaasClient('k', 'sandbox').reactivateWebhook('wh_1')).rejects.toMatchObject({ status: 400 })
  })
})
