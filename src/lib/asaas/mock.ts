import type { AsaasClient } from './client'
import { AsaasError } from './types'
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

// Cobranças avulsas e webhooks simulados.
const payments = new Map<string, AsaasPayment>()
const webhooks = new Map<string, { enabled: boolean; interrupted: boolean }>()

const MOCK_PIX_IMAGE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const MOCK_PIX_PAYLOAD = '00020126580014br.gov.bcb.pix0136mock-pix-key5204000053039865802BR5909SERVICOAG6007MOCK0000MOCK'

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
    async createPayment(input) {
      log('createPayment', input)
      const id = mockId('mock_pay')
      const parcelado = input.installmentCount !== undefined && input.installmentCount > 1
      const installment = parcelado ? mockId('mock_ins') : null
      const value = parcelado ? (input.totalValue ?? 0) / (input.installmentCount as number) : (input.value ?? 0)
      const invoiceUrl = `https://sandbox.asaas.com/i/${id}`
      payments.set(id, {
        id,
        customer: input.customer,
        value,
        dueDate: input.dueDate,
        status: 'PENDING',
        invoiceUrl,
        externalReference: input.externalReference,
        installment,
        billingType: input.billingType,
      })
      return { id, installment, invoiceUrl }
    },
    async getPixQrCode(paymentId) {
      log('getPixQrCode', { paymentId })
      const expirationDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
      return { encodedImage: MOCK_PIX_IMAGE, payload: MOCK_PIX_PAYLOAD, expirationDate }
    },
    async getPayment(paymentId) {
      log('getPayment', { paymentId })
      const p = payments.get(paymentId)
      if (!p) throw new AsaasError(404, ['Cobrança não encontrada'])
      return { ...p }
    },
    async cancelPayment(paymentId) {
      log('cancelPayment', { paymentId })
      payments.delete(paymentId)
    },
    async cancelInstallment(installmentId) {
      log('cancelInstallment', { installmentId })
      Array.from(payments.entries()).forEach(([id, p]) => { if (p.installment === installmentId) payments.delete(id) })
    },
    async checkAccess() {
      log('checkAccess')
    },
    async getAccountFees() {
      log('getAccountFees')
      return {
        creditCard: {
          operationValue: 0.49,
          oneInstallmentPercentage: 2.99,
          upToSixInstallmentsPercentage: 3.49,
          upToTwelveInstallmentsPercentage: 3.99,
          hasValidDiscount: false,
        },
        pix: { fixedFeeValue: 1.99 },
      }
    },
    async createWebhook(input) {
      log('createWebhook', { url: input.url, email: input.email })
      const id = mockId('mock_wh')
      webhooks.set(id, { enabled: true, interrupted: false })
      return { id }
    },
    async deleteWebhook(id) {
      log('deleteWebhook', { id })
      webhooks.delete(id)
    },
    async getWebhook(id) {
      log('getWebhook', { id })
      const w = webhooks.get(id)
      return w ? { ...w } : null
    },
    async reactivateWebhook(id) {
      log('reactivateWebhook', { id })
      const w = webhooks.get(id)
      if (w) {
        w.enabled = true
        w.interrupted = false
      }
    },
  }
}
