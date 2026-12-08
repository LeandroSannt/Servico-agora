import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import axios from 'axios'
import type { EquipmentInput } from '@/lib/validations'

export interface Equipment {
  id: string
  name: string
  brand: string | null
  model: string | null
  serialNumber: string | null
  color: string | null
  notes: string | null
  isActive: boolean
  clientId: string
  tags: string[]
  photos: { id: string }[]
}

export function useClientEquipments(clientId: string | null | undefined, opts: { includeArchived?: boolean } = {}) {
  const includeArchived = !!opts.includeArchived
  return useQuery<Equipment[]>({
    queryKey: ['client-equipments', clientId, includeArchived],
    queryFn: async () =>
      (await axios.get(`/api/clients/${clientId}/equipments`, { params: includeArchived ? { includeArchived: 1 } : {} })).data,
    enabled: !!clientId,
    placeholderData: keepPreviousData,
  })
}

export interface EquipmentMaintenance {
  id: string
  name: string
  totalKm: number | null
  recommendations: { id: string; text: string; orderNumber: string; createdAt: string }[]
  alerts: {
    key: string
    label: string
    icon: string
    kmSince: number
    thresholdKm: number
    status: 'overdue' | 'warning'
  }[]
}

/** Km, componentes vencidos e recomendações em aberto dos equipamentos do cliente (vazio se não há). */
export function useClientMaintenance(clientId: string | null | undefined) {
  return useQuery<EquipmentMaintenance[]>({
    queryKey: ['client-maintenance', clientId],
    queryFn: async () => (await axios.get(`/api/clients/${clientId}/maintenance`)).data.equipments,
    enabled: !!clientId,
  })
}

/** A loja dá baixa na recomendação do mecânico (resolvida em outra visita). */
export function useResolveClientRecommendation(clientId: string | null | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (recommendationId: string) =>
      (await axios.patch(`/api/clients/${clientId}/recommendations/${recommendationId}`)).data as { ok: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['client-maintenance', clientId] }),
  })
}

function useInvalidate(clientId: string) {
  const queryClient = useQueryClient()
  // Prefixo: invalida as variantes com e sem arquivados
  return () => queryClient.invalidateQueries({ queryKey: ['client-equipments', clientId] })
}

export function useCreateEquipment(clientId: string) {
  const invalidate = useInvalidate(clientId)
  return useMutation({
    mutationFn: async (data: EquipmentInput) => (await axios.post(`/api/clients/${clientId}/equipments`, data)).data as Equipment,
    onSuccess: invalidate,
  })
}

export function useUpdateEquipment(clientId: string) {
  const invalidate = useInvalidate(clientId)
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<EquipmentInput> & { isActive?: boolean } }) =>
      (await axios.patch(`/api/clients/${clientId}/equipments/${id}`, data)).data as Equipment,
    onSuccess: invalidate,
  })
}

export function useDeleteEquipment(clientId: string) {
  const invalidate = useInvalidate(clientId)
  return useMutation({
    mutationFn: async (id: string) =>
      (await axios.delete(`/api/clients/${clientId}/equipments/${id}`)).data as { archived: boolean },
    onSuccess: invalidate,
  })
}

/** URL da imagem da foto (GET binário; usar como src). */
export function equipmentPhotoUrl(clientId: string, equipmentId: string, photoId: string) {
  return `/api/clients/${clientId}/equipments/${equipmentId}/photos/${photoId}`
}

export function useUploadEquipmentPhoto(clientId: string) {
  const invalidate = useInvalidate(clientId)
  return useMutation({
    mutationFn: async ({ equipmentId, dataUrl }: { equipmentId: string; dataUrl: string }) =>
      (await axios.post(`/api/clients/${clientId}/equipments/${equipmentId}/photos`, { dataUrl })).data as { id: string },
    onSuccess: invalidate,
  })
}

export function useDeleteEquipmentPhoto(clientId: string) {
  const invalidate = useInvalidate(clientId)
  return useMutation({
    mutationFn: async ({ equipmentId, photoId }: { equipmentId: string; photoId: string }) =>
      (await axios.delete(`/api/clients/${clientId}/equipments/${equipmentId}/photos/${photoId}`)).data as { ok: true },
    onSuccess: invalidate,
  })
}
