import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { PaymentBlockState } from '@/lib/payments/order-charge'

export type { PaymentBlockState, ChargeView } from '@/lib/payments/order-charge'

export type OrderPaymentSource = { kind: 'public'; token: string } | { kind: 'staff'; orderId: string }

export type StartChargeInput = { method: 'PIX' | 'CREDIT_CARD'; installments?: number; document?: string }

const baseUrl = (s: OrderPaymentSource) =>
  s.kind === 'public' ? `/api/public/os/${s.token}/payment` : `/api/orders/${s.orderId}/payment`

const keyOf = (s: OrderPaymentSource) => ['order-payment', s.kind, s.kind === 'public' ? s.token : s.orderId]

// Mensagem de erro da API (400/502/500) e o código, quando houver
export function paymentErrorInfo(e: unknown): { message: string; code?: string } {
  const data = (e as { response?: { data?: { error?: unknown; code?: unknown } } } | null)?.response?.data
  return {
    message: typeof data?.error === 'string' ? data.error : 'Não foi possível concluir. Tente de novo.',
    code: typeof data?.code === 'string' ? data.code : undefined,
  }
}

export function useOrderPayment(source: OrderPaymentSource) {
  return useQuery<PaymentBlockState>({
    queryKey: keyOf(source),
    queryFn: async () => (await axios.get<PaymentBlockState>(baseUrl(source))).data,
    staleTime: 0,
    // Consulta a cada 5 s só enquanto há cobrança pendente e a aba está visível
    refetchInterval: (query) =>
      query.state.data?.charge?.status === 'PENDING' && document.visibilityState === 'visible' ? 5000 : false,
  })
}

export function useStartCharge(source: OrderPaymentSource) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: StartChargeInput) => (await axios.post<PaymentBlockState>(baseUrl(source), input)).data,
    onSuccess: (data) => qc.setQueryData(keyOf(source), data),
  })
}

export function useCancelCharge(orderId: string) {
  const qc = useQueryClient()
  const source: OrderPaymentSource = { kind: 'staff', orderId }
  return useMutation({
    mutationFn: async () => (await axios.delete<PaymentBlockState>(baseUrl(source))).data,
    onSuccess: (data) => qc.setQueryData(keyOf(source), data),
  })
}

export function useSyncCharge(orderId: string) {
  const qc = useQueryClient()
  const source: OrderPaymentSource = { kind: 'staff', orderId }
  return useMutation({
    mutationFn: async () => (await axios.post<PaymentBlockState>(`${baseUrl(source)}/sync`)).data,
    onSuccess: (data) => {
      qc.setQueryData(keyOf(source), data)
      if (data.paid) qc.invalidateQueries({ queryKey: ['orders'] })
    },
  })
}

// Situação do pagamento online de uma OS (equipe), fora do react-query: a finalização usa para
// saber se a matriz recebe online e perguntar se repassa as taxas do Asaas
export async function fetchOrderPaymentState(orderId: string): Promise<PaymentBlockState> {
  return (await axios.get<PaymentBlockState>(`/api/orders/${orderId}/payment`)).data
}
