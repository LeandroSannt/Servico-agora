import type { AsaasClient } from './client'
import type { AsaasPayment } from './types'

function log(action: string, payload?: unknown) {
  console.log(`[Asaas:MOCK] ${action}`, payload ?? '')
}

let counter = 0

function mockId(prefix: string) {
  counter += 1
  return `${prefix}_${counter}_${Math.random().toString(36).slice(2, 8)}`
}

// Assinaturas simuladas: permite sincronizar várias vezes sem duplicar cobranças.
const subscriptions = new Map<string, { customer: string; value: number; nextDueDate: string }>()

/** Cliente simulado: não faz chamadas de rede, só registra no console. */
export function mockAsaasClient(): AsaasClient {
  return {
    async createCustomer(input) {
      log('createCustomer', { name: input.name, externalReference: input.externalReference })
      return { id: mockId('mock_cus') }
    },
    async createSubscription(input) {
      log('createSubscription', input)
      const id = mockId('mock_sub')
      subscriptions.set(id, { customer: input.customer, value: input.value, nextDueDate: input.nextDueDate })
      return { id }
    },
    async updateSubscriptionValue(id, value) {
      log('updateSubscriptionValue', { id, value })
      const sub = subscriptions.get(id)
      if (sub) sub.value = value
    },
    async cancelSubscription(id) {
      log('cancelSubscription', { id })
      subscriptions.delete(id)
    },
    async listCustomerSubscriptions(customerId) {
      log('listCustomerSubscriptions', { customerId })
      return Array.from(subscriptions.entries())
        .filter(([, s]) => s.customer === customerId)
        .map(([id, s]) => ({ id, status: 'ACTIVE', deleted: false, value: s.value, nextDueDate: s.nextDueDate }))
    },
    async listSubscriptionPayments(id) {
      log('listSubscriptionPayments', { id })
      const sub = subscriptions.get(id)
      const fallbackDue = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      const payment: AsaasPayment = {
        id: `mock_pay_${id}`,
        customer: 'mock_customer',
        subscription: id,
        value: sub?.value ?? 99.9,
        dueDate: sub?.nextDueDate ?? fallbackDue,
        status: 'PENDING',
        invoiceUrl: `https://sandbox.asaas.com/i/${id}`,
      }
      return [payment]
    },
  }
}
