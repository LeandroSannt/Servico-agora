import type { AsaasClient } from './client'
import type { AsaasPayment } from './types'

function log(action: string, payload?: unknown) {
  console.log(`[Asaas:MOCK] ${action}`, payload ?? '')
}

function mockId() {
  return `mock_${Date.now()}`
}

/** Cliente simulado: não faz chamadas de rede, só registra no console. */
export function mockAsaasClient(): AsaasClient {
  return {
    async createCustomer(input) {
      log('createCustomer', input)
      return { id: mockId() }
    },
    async createSubscription(input) {
      log('createSubscription', input)
      return { id: mockId() }
    },
    async updateSubscriptionValue(id, value) {
      log('updateSubscriptionValue', { id, value })
    },
    async cancelSubscription(id) {
      log('cancelSubscription', { id })
    },
    async listSubscriptionPayments(id) {
      log('listSubscriptionPayments', { id })
      const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      const payment: AsaasPayment = {
        id: `mock_pay_${Date.now()}`,
        customer: 'mock_customer',
        subscription: id,
        value: 0,
        dueDate: due,
        status: 'PENDING',
        invoiceUrl: 'https://sandbox.asaas.com/i/mock',
      }
      return [payment]
    },
  }
}
