import { useQuery } from '@tanstack/react-query'
import axios from 'axios'

export type BillingSituation = 'SEM_ASSINATURA' | 'EM_DIA' | 'ATRASADA' | 'BLOQUEADA' | 'CANCELADA'

export interface BillingStatus {
  situation: BillingSituation
  blocked: boolean
  blockReason: 'MANUAL' | 'OVERDUE' | null
  blockDate: string | null // 'YYYY-MM-DD'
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
