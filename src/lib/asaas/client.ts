import { mockAsaasClient } from './mock'
import { AsaasError } from './types'
import type { AsaasBillingType, AsaasPayment, SubscriptionCycle } from './types'

// Taxas da conta Asaas usadas no pagamento da OS (os demais campos da resposta são ignorados)
export type AsaasAccountFees = {
  creditCard: {
    operationValue: number
    oneInstallmentPercentage: number
    upToSixInstallmentsPercentage: number
    upToTwelveInstallmentsPercentage: number
    discountOneInstallmentPercentage?: number | null
    discountUpToSixInstallmentsPercentage?: number | null
    discountUpToTwelveInstallmentsPercentage?: number | null
    hasValidDiscount?: boolean
    discountExpiration?: string | null
  }
  pix: {
    fixedFeeValue: number | null
    fixedFeeValueWithDiscount?: number | null
    discountExpiration?: string | null
  }
}

export interface AsaasClient {
  createCustomer(input: { name: string; cpfCnpj: string; email?: string; externalReference?: string }): Promise<{ id: string }>
  createSubscription(input: {
    customer: string
    billingType: AsaasBillingType
    cycle: SubscriptionCycle
    value: number
    nextDueDate: string
    description: string
    externalReference: string
  }): Promise<{ id: string }>
  updateSubscriptionValue(id: string, value: number): Promise<void> // envia updatePendingPayments: true
  cancelSubscription(id: string): Promise<void>
  listSubscriptionPayments(id: string): Promise<AsaasPayment[]>
  listCustomerSubscriptions(customerId: string): Promise<AsaasSubscriptionSummary[]>

  // Cobrança avulsa (pagamento da OS) e webhook da empresa
  createPayment(input: AsaasCreatePaymentInput): Promise<{ id: string; installment: string | null; invoiceUrl: string | null }>
  getPixQrCode(paymentId: string): Promise<{ encodedImage: string; payload: string; expirationDate: string }>
  getPayment(paymentId: string): Promise<AsaasPayment>
  cancelPayment(paymentId: string): Promise<void>
  cancelInstallment(installmentId: string): Promise<void>
  checkAccess(): Promise<void>
  // Taxas do contrato da conta (GET /myAccount/fees), só a parte de cobrança que usamos
  getAccountFees(): Promise<AsaasAccountFees>
  createWebhook(input: { url: string; email: string; authToken: string }): Promise<{ id: string }>
  deleteWebhook(id: string): Promise<void>
  getWebhook(id: string): Promise<{ enabled: boolean; interrupted: boolean } | null>
  reactivateWebhook(id: string): Promise<void>
}

export interface AsaasCreatePaymentInput {
  customer: string
  billingType: 'PIX' | 'CREDIT_CARD'
  dueDate: string
  description: string
  externalReference: string
  value?: number
  installmentCount?: number
  totalValue?: number
}

export const ASAAS_WEBHOOK_EVENTS = [
  'PAYMENT_CREATED',
  'PAYMENT_UPDATED',
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_DELETED',
  'PAYMENT_RESTORED',
  'PAYMENT_REFUNDED',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
] as const

export interface AsaasSubscriptionSummary {
  id: string
  status: string // ACTIVE, INACTIVE, EXPIRED
  value: number
  nextDueDate: string
  cycle?: string
  deleted?: boolean
}

export function asaasBaseUrl(env: string | undefined): string {
  return env === 'production' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3'
}

const REQUEST_TIMEOUT_MS = 20000
const PAGE_SIZE = 100
const MAX_PAGES = 50

export function createAsaasClient(apiKey: string, env: string | undefined): AsaasClient {
  const baseUrl = asaasBaseUrl(env)

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          access_token: apiKey,
          'User-Agent': 'servico-agora',
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        // Roda dentro de transação com trava de 30 s: não pode esperar indefinidamente
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (e) {
      if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
        throw new AsaasError(0, ['O Asaas demorou demais para responder. Tente novamente.'])
      }
      throw e
    }
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }
    if (!res.ok) {
      const errors = (data as { errors?: { description?: string }[] } | null)?.errors
      const messages = Array.isArray(errors)
        ? errors.map((e) => e.description).filter((d): d is string => !!d)
        : []
      throw new AsaasError(res.status, messages)
    }
    return data as T
  }

  function requireId(r: { id?: string } | null): { id: string } {
    if (!r || typeof r.id !== 'string' || !r.id) {
      throw new AsaasError(0, ['Resposta do Asaas sem identificador'])
    }
    return { id: r.id }
  }

  return {
    async createCustomer(input) {
      return requireId(await request<{ id?: string } | null>('POST', '/customers', input))
    },
    async createSubscription(input) {
      return requireId(
        await request<{ id?: string } | null>('POST', '/subscriptions', input),
      )
    },
    async updateSubscriptionValue(id, value) {
      await request('PUT', `/subscriptions/${encodeURIComponent(id)}`, { value, updatePendingPayments: true })
    },
    async cancelSubscription(id) {
      await request('DELETE', `/subscriptions/${encodeURIComponent(id)}`)
    },
    async listSubscriptionPayments(id) {
      const all: AsaasPayment[] = []
      let offset = 0
      for (let pages = 0; ; pages++) {
        if (pages >= MAX_PAGES) {
          throw new AsaasError(0, [`Listagem de cobranças excedeu ${MAX_PAGES} páginas`])
        }
        const page = await request<{ data?: AsaasPayment[]; hasMore?: boolean }>(
          'GET',
          `/subscriptions/${encodeURIComponent(id)}/payments?offset=${offset}&limit=${PAGE_SIZE}`,
        )
        const data = page.data ?? []
        all.push(...data)
        if (!page.hasMore || data.length === 0) break
        offset += data.length
      }
      return all
    },
    async listCustomerSubscriptions(customerId) {
      const all: AsaasSubscriptionSummary[] = []
      let offset = 0
      for (let pages = 0; ; pages++) {
        if (pages >= MAX_PAGES) {
          throw new AsaasError(0, [`Listagem de assinaturas excedeu ${MAX_PAGES} páginas`])
        }
        const page = await request<{ data?: AsaasSubscriptionSummary[]; hasMore?: boolean }>(
          'GET',
          `/subscriptions?customer=${encodeURIComponent(customerId)}&offset=${offset}&limit=${PAGE_SIZE}`,
        )
        const data = page.data ?? []
        all.push(...data)
        if (!page.hasMore || data.length === 0) break
        offset += data.length
      }
      return all
    },
    async createPayment(input) {
      const { value, installmentCount, totalValue, ...rest } = input
      const body =
        installmentCount !== undefined && installmentCount > 1
          ? { ...rest, installmentCount, totalValue }
          : { ...rest, value }
      const res = await request<{ id?: string; installment?: string | null; invoiceUrl?: string | null } | null>(
        'POST',
        '/payments',
        body,
      )
      const { id } = requireId(res)
      return { id, installment: res?.installment ?? null, invoiceUrl: res?.invoiceUrl ?? null }
    },
    async getPixQrCode(paymentId) {
      const r = await request<{ encodedImage?: string; payload?: string; expirationDate?: string } | null>(
        'GET',
        `/payments/${encodeURIComponent(paymentId)}/pixQrCode`,
      )
      if (!r || !r.encodedImage || !r.payload) {
        throw new AsaasError(0, ['Resposta do Asaas sem QR Code Pix'])
      }
      return { encodedImage: r.encodedImage, payload: r.payload, expirationDate: r.expirationDate ?? '' }
    },
    async getPayment(paymentId) {
      const r = await request<AsaasPayment | null>('GET', `/payments/${encodeURIComponent(paymentId)}`)
      if (!r) throw new AsaasError(0, ['Resposta do Asaas vazia'])
      return r
    },
    async cancelPayment(paymentId) {
      await request('DELETE', `/payments/${encodeURIComponent(paymentId)}`)
    },
    async cancelInstallment(installmentId) {
      await request('DELETE', `/installments/${encodeURIComponent(installmentId)}`)
    },
    async checkAccess() {
      try {
        await request('GET', '/customers?limit=1')
      } catch (e) {
        if (e instanceof AsaasError && e.status === 401) {
          throw new AsaasError(401, ['Chave do Asaas inválida'])
        }
        throw e
      }
    },
    async getAccountFees() {
      const r = await request<{ payment?: { creditCard?: AsaasAccountFees['creditCard']; pix?: AsaasAccountFees['pix'] } } | null>(
        'GET',
        '/myAccount/fees',
      )
      if (!r?.payment?.creditCard || !r.payment.pix) throw new AsaasError(502, ['Resposta de taxas inesperada do Asaas'])
      return { creditCard: r.payment.creditCard, pix: r.payment.pix }
    },
    async createWebhook(input) {
      return requireId(
        await request<{ id?: string } | null>('POST', '/webhooks', {
          name: 'Serviço Agora - pagamento da OS',
          url: input.url,
          email: input.email,
          authToken: input.authToken,
          enabled: true,
          interrupted: false,
          apiVersion: 3,
          sendType: 'SEQUENTIALLY',
          events: [...ASAAS_WEBHOOK_EVENTS],
        }),
      )
    },
    async deleteWebhook(id) {
      await request('DELETE', `/webhooks/${encodeURIComponent(id)}`)
    },
    async getWebhook(id) {
      try {
        const r = await request<{ enabled?: boolean; interrupted?: boolean } | null>(
          'GET',
          `/webhooks/${encodeURIComponent(id)}`,
        )
        if (!r) return null
        return { enabled: !!r.enabled, interrupted: !!r.interrupted }
      } catch (e) {
        if (e instanceof AsaasError && e.status === 404) return null
        throw e
      }
    },
    async reactivateWebhook(id) {
      const path = `/webhooks/${encodeURIComponent(id)}`
      await request('PUT', path, { enabled: true, interrupted: false })
      // O removeBackoff tem limite de chamadas e só vale se houver penalização: falha não é fatal.
      try {
        await request('POST', `${path}/removeBackoff`)
      } catch (e) {
        const status = e instanceof AsaasError ? e.status : 'erro'
        console.warn(`[Asaas] removeBackoff do webhook ${id} não aplicado (${status})`)
      }
    },
  }
}

export function platformAsaas(): AsaasClient {
  if (process.env.ASAAS_MOCK === 'true') return mockAsaasClient()
  const apiKey = process.env.ASAAS_API_KEY
  if (!apiKey) {
    throw new Error('ASAAS_API_KEY não configurada: defina a chave do Asaas ou use ASAAS_MOCK=true')
  }
  return createAsaasClient(apiKey, process.env.ASAAS_ENV)
}
