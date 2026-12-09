import { mockAsaasClient } from './mock'
import { AsaasError } from './types'
import type { AsaasBillingType, AsaasPayment } from './types'

export interface AsaasClient {
  createCustomer(input: { name: string; cpfCnpj: string; email?: string; externalReference?: string }): Promise<{ id: string }>
  createSubscription(input: {
    customer: string
    billingType: AsaasBillingType
    value: number
    nextDueDate: string
    description: string
    externalReference: string
  }): Promise<{ id: string }>
  updateSubscriptionValue(id: string, value: number): Promise<void> // envia updatePendingPayments: true
  cancelSubscription(id: string): Promise<void>
  listSubscriptionPayments(id: string): Promise<AsaasPayment[]>
}

export function asaasBaseUrl(env: string | undefined): string {
  return env === 'production' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3'
}

const PAGE_SIZE = 100

export function createAsaasClient(apiKey: string, env: string | undefined): AsaasClient {
  const baseUrl = asaasBaseUrl(env)

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        access_token: apiKey,
        'User-Agent': 'servico-agora',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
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

  return {
    async createCustomer(input) {
      const r = await request<{ id: string }>('POST', '/customers', input)
      return { id: r.id }
    },
    async createSubscription(input) {
      const r = await request<{ id: string }>('POST', '/subscriptions', { ...input, cycle: 'MONTHLY' })
      return { id: r.id }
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
      for (;;) {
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
