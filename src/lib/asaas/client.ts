import { mockAsaasClient } from './mock'
import { AsaasError } from './types'
import type { AsaasBillingType, AsaasPayment, SubscriptionCycle } from './types'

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
}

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
