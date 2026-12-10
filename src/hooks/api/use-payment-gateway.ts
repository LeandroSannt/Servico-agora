import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { GatewayView } from '@/lib/payments/gateway'

export type PaymentGatewayView = GatewayView

const key = (companyId?: string) => ['payment-gateway', companyId ?? 'own']

export function usePaymentGateway(companyId?: string) {
  return useQuery<PaymentGatewayView>({
    queryKey: key(companyId),
    queryFn: async () => (await axios.get('/api/payments/gateway', { params: { companyId } })).data,
  })
}

export function useSaveGatewayKey(companyId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { apiKey?: string; maxInstallments: number }) =>
      (await axios.put<PaymentGatewayView>('/api/payments/gateway', input, { params: { companyId } })).data,
    onSuccess: (data) => {
      qc.setQueryData(key(companyId), data)
      qc.invalidateQueries({ queryKey: ['companies'] })
    },
  })
}

export function useRemoveGatewayKey(companyId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => (await axios.delete<PaymentGatewayView>('/api/payments/gateway', { params: { companyId } })).data,
    onSuccess: (data) => {
      qc.setQueryData(key(companyId), data)
      qc.invalidateQueries({ queryKey: ['companies'] })
    },
  })
}

// Lê de novo as taxas do contrato Asaas da empresa
export function useRefreshGatewayFees(companyId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () =>
      (await axios.post<PaymentGatewayView>('/api/payments/gateway/fees', {}, { params: { companyId } })).data,
    onSuccess: (data) => qc.setQueryData(key(companyId), data),
  })
}

// Confere (check) ou reativa (reactivate) o webhook no Asaas
export function useGatewayWebhookAction(companyId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (action: 'check' | 'reactivate') =>
      (await axios.post<PaymentGatewayView>('/api/payments/gateway/webhook', { action }, { params: { companyId } })).data,
    onSuccess: (data) => {
      qc.setQueryData(key(companyId), data)
      qc.invalidateQueries({ queryKey: ['companies'] })
    },
  })
}

// Super admin: libera/desliga o gateway de uma empresa (tela Empresas)
export function useToggleCompanyGateway() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ companyId, enabled }: { companyId: string; enabled: boolean }) =>
      (await axios.patch<{ status: string }>(`/api/admin/companies/${companyId}/gateway`, { enabled })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['companies'] })
      qc.invalidateQueries({ queryKey: ['payment-gateway'] })
    },
  })
}
