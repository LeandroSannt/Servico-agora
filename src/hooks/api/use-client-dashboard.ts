import { useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'

const QUERY_KEY = ['client-dashboard']

// Sessão vencida (ou cadastro apagado) no meio do uso: qualquer chamada devolve 401 e o
// cliente volta para o login com o aviso, em vez de ficar numa tela que não salva nada
const api = axios.create()
api.interceptors.response.use(undefined, (error) => {
  if (error?.response?.status === 401 && typeof window !== 'undefined') {
    window.location.assign('/cliente/login?error=session_expired')
  }
  return Promise.reject(error)
})

/**
 * Confere a sessão ao abrir o painel e sempre que a aba volta a ficar visível. Com a sessão
 * válida ela é renovada; vencida (aba esquecida aberta), o 401 leva ao login com o aviso.
 */
export function useClientSessionCheck() {
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') api.get('/api/cliente/session').catch(() => {})
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
}

export function useClientDashboard(initialData?: unknown) {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => (await api.get('/api/cliente/dashboard')).data,
    initialData,
  })
}

export function useResetComponent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipmentId, componentKey, currentKm }: { equipmentId: string; componentKey: string; currentKm: number }) =>
      (await api.post(`/api/cliente/equipment/${equipmentId}/reset-component`, { componentKey, currentKm })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}

/** Cliente marca a recomendação do mecânico como resolvida; ela sai dos alertas. */
export function useResolveRecommendation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => (await api.post(`/api/cliente/recommendations/${id}/resolve`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}

/** Cliente cadastra um equipamento dele, opcionalmente já ligado a uma bike do Strava. */
export function useAddEquipment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: { name: string; brand?: string; model?: string; stravaGearId?: string | null }) =>
      (await api.post('/api/cliente/equipment', data)).data as { id: string },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}

/** Liga um equipamento sem km a uma bike do Strava do cliente. */
export function useLinkStravaBike() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipmentId, stravaGearId }: { equipmentId: string; stravaGearId: string }) =>
      (await api.post(`/api/cliente/equipment/${equipmentId}/strava-bike`, { stravaGearId })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}

export function useAddCustomComponent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ equipmentId, ...data }: { equipmentId: string; label: string; thresholdKm: number; currentKm: number; icon: string }) =>
      (await api.post(`/api/cliente/equipment/${equipmentId}/custom-component`, data)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}
