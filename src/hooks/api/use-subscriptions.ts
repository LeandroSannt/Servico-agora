import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { CreateSubscriptionInput, SubscriptionActionInput } from '@/lib/validations/subscription'

export type BillingSituation = 'SEM_ASSINATURA' | 'EM_DIA' | 'ATRASADA' | 'BLOQUEADA' | 'CANCELADA'

export interface BillingStatus {
  situation: BillingSituation
  blocked: boolean
  blockReason: 'MANUAL' | 'OVERDUE' | null
  blockDate: string | null // 'YYYY-MM-DD'
  accessGrantedUntil: string | null // 'YYYY-MM-DD', liberação temporária
  today: string // 'YYYY-MM-DD' (São Paulo)
  isCompanyAdmin: boolean
  openInvoice: { value: number; dueDate: string; invoiceUrl: string | null } | null
}

const FIVE_MINUTES = 5 * 60 * 1000

export function useBillingStatus() {
  return useQuery<BillingStatus>({
    queryKey: ['billing-status'],
    queryFn: async () => {
      const { data } = await axios.get<BillingStatus>('/api/billing/status')
      return data
    },
    refetchInterval: FIVE_MINUTES,
    refetchOnWindowFocus: true,
    retry: false,
  })
}

// ---- Área do super admin (/admin/assinaturas) ----

export interface SubscriptionSummary {
  companyId: string
  name: string
  cnpj: string
  isActive: boolean
  hasActiveSubscription: boolean
  accessGrantedUntil: string | null // 'YYYY-MM-DD'
  monthlyValue: number | null
  dueDay: number | null
  cycle: string | null
  situation: BillingSituation
  blocked: boolean
  blockReason: 'MANUAL' | 'OVERDUE' | null
  blockDate: string | null // 'YYYY-MM-DD'
  overdueDays: number
  nextDueDate: string | null // 'YYYY-MM-DD'
}

export interface SubscriptionInvoice {
  id: string
  value: number
  dueDate: string // 'YYYY-MM-DD'
  status: 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELED' | 'REFUNDED'
  paidAt: string | null
  invoiceUrl: string | null
}

export interface SubscriptionDetail extends SubscriptionSummary {
  invoices: SubscriptionInvoice[]
}

interface SubscriptionsResponse {
  data: SubscriptionSummary[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

interface UseSubscriptionsParams {
  search?: string
  status?: string
  page?: number
  limit?: number
}

export function useSubscriptions(params: UseSubscriptionsParams = {}) {
  const { search = '', status = '', page = 1, limit = 10 } = params

  return useQuery<SubscriptionsResponse>({
    queryKey: ['subscriptions', { search, status, page, limit }],
    queryFn: async () => {
      const { data } = await axios.get<SubscriptionsResponse>('/api/admin/subscriptions', {
        params: { search: search || undefined, status: status || undefined, page, limit },
      })
      return data
    },
  })
}

export function useSubscriptionDetail(companyId: string | null) {
  return useQuery<SubscriptionDetail>({
    queryKey: ['subscription', companyId],
    queryFn: async () => {
      const { data } = await axios.get<SubscriptionDetail>(`/api/admin/subscriptions/${companyId}`)
      return data
    },
    enabled: !!companyId,
  })
}

function useInvalidateSubscriptions() {
  const queryClient = useQueryClient()
  return (companyId: string) => {
    queryClient.invalidateQueries({ queryKey: ['subscriptions'] })
    queryClient.invalidateQueries({ queryKey: ['subscription', companyId] })
    queryClient.invalidateQueries({ queryKey: ['billing-status'] })
  }
}

export function useCreateSubscription() {
  const invalidate = useInvalidateSubscriptions()
  return useMutation({
    mutationFn: async ({ companyId, data }: { companyId: string; data: CreateSubscriptionInput }) => {
      const res = await axios.post<SubscriptionDetail>(`/api/admin/subscriptions/${companyId}`, data)
      return res.data
    },
    onSuccess: (_, v) => invalidate(v.companyId),
  })
}

/** changeValue | block | unblock | grant | revokeGrant | sync */
export function useSubscriptionAction() {
  const invalidate = useInvalidateSubscriptions()
  return useMutation({
    mutationFn: async ({ companyId, data }: { companyId: string; data: SubscriptionActionInput }) => {
      const res = await axios.patch<SubscriptionDetail>(`/api/admin/subscriptions/${companyId}`, data)
      return res.data
    },
    onSuccess: (_, v) => invalidate(v.companyId),
  })
}

export function useCancelSubscription() {
  const invalidate = useInvalidateSubscriptions()
  return useMutation({
    mutationFn: async (companyId: string) => {
      const res = await axios.delete<SubscriptionDetail>(`/api/admin/subscriptions/${companyId}`)
      return res.data
    },
    onSuccess: (_, companyId) => invalidate(companyId),
  })
}
