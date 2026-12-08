import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import axios from 'axios'
import type { ServiceOrderFormData } from '@/lib/validations'

interface OrderService {
  id: string
  serviceName: string
  description: string | null
  price: number
  quantity: number
  serviceId: string | null
  packageUsage?: { quantity: number; clientPackage: { id: string; name: string } } | null
  service?: { price: number | string } | null
  equipments?: { equipment: { id: string; name: string; isActive: boolean } }[]
}

interface Order {
  id: string
  orderNumber: string
  description: string | null
  status: 'RECEIVED' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED' | 'PAID'
  totalAmount: number
  clientId: string
  storeId: string
  client: { id: string; name: string; phone: string; email: string | null }
  store: { id: string; name: string }
  createdBy: { id: string; name: string } | null
  services: OrderService[]
  products?: { id: string; name: string; quantity: number; unitPrice: number | string }[]
  createdAt: string
  updatedAt: string
}

interface OrdersResponse {
  data: Order[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

interface UseOrdersParams {
  search?: string
  status?: string
  storeId?: string
  companyId?: string
  clientId?: string
  startDate?: string
  endDate?: string
  page?: number
  limit?: number
}

export function useOrders(params: UseOrdersParams = {}) {
  const { search = '', status, storeId, companyId, clientId, startDate, endDate, page = 1, limit = 10 } = params

  return useQuery<OrdersResponse>({
    queryKey: ['orders', { search, status, storeId, companyId, clientId, startDate, endDate, page, limit }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data } = await axios.get('/api/orders', {
        params: { search, status, storeId, companyId, clientId, startDate, endDate, page, limit },
      })
      return data
    },
  })
}

export function useOrder(id: string | null) {
  return useQuery<Order>({
    queryKey: ['order', id],
    queryFn: async () => {
      const { data } = await axios.get(`/api/orders/${id}`)
      return data
    },
    enabled: !!id,
  })
}

export function useCreateOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (data: ServiceOrderFormData) => {
      const response = await axios.post('/api/orders', data)
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
      queryClient.invalidateQueries({ queryKey: ['services'] }) // Invalidar serviços caso novos tenham sido salvos
      queryClient.invalidateQueries({ queryKey: ['client-packages'] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export function useUpdateOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<ServiceOrderFormData> }) => {
      const response = await axios.put(`/api/orders/${id}`, data)
      return response.data
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['order', variables.id] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
      queryClient.invalidateQueries({ queryKey: ['services'] }) // Invalidar serviços caso novos tenham sido salvos
      queryClient.invalidateQueries({ queryKey: ['client-packages'] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}

export interface OrderEquipmentKm {
  id: string
  name: string
  suggestedKm: number | null
  renews: { key: string; label: string; icon: string }[]
  askKm: boolean
  recommendation: string
}

/** Equipamentos da OS confirmados ao finalizar: km e recomendação (vazio = finaliza direto). */
export async function fetchOrderEquipmentKm(orderId: string): Promise<OrderEquipmentKm[]> {
  const { data } = await axios.get(`/api/orders/${orderId}/equipment-km`)
  return data.equipments
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      status,
      pausedReason,
      equipmentKm,
      recommendations,
    }: {
      id: string
      status: string
      pausedReason?: string
      equipmentKm?: Record<string, number>
      recommendations?: Record<string, string>
    }) => {
      const response = await axios.patch(`/api/orders/${id}`, { status, pausedReason, equipmentKm, recommendations })
      return response.data
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['client-maintenance'] }) // finalizar zera componentes
      queryClient.invalidateQueries({ queryKey: ['order', variables.id] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })
}

/** Desconto (%) e serviços não cobrados pelo detalhe da OS; devolve a OS atualizada. */
export function useUpdateOrderPricing() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      discountPercent,
      notChargedServiceIds,
    }: {
      id: string
      discountPercent: number
      notChargedServiceIds: string[]
    }) => {
      const response = await axios.patch(`/api/orders/${id}/pricing`, { discountPercent, notChargedServiceIds })
      return response.data
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['order', variables.id] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
    },
  })
}

export function useDeleteOrder() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => {
      const response = await axios.delete(`/api/orders/${id}`)
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] })
      queryClient.invalidateQueries({ queryKey: ['client-packages'] })
      queryClient.invalidateQueries({ queryKey: ['clients'] })
    },
  })
}
