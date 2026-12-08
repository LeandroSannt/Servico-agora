import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import type { MaintenanceDueClient } from '@/lib/strava/maintenance-due'

export type { MaintenanceDueClient }

const QUERY_KEY = ['maintenance-due']

/** Clientes com componente vencido (pelo km já guardado do Strava), para a loja avisar. */
export function useMaintenanceDue() {
  return useQuery<MaintenanceDueClient[]>({
    queryKey: QUERY_KEY,
    queryFn: async () => (await axios.get('/api/clients/maintenance-due')).data.clients,
    staleTime: 5 * 60 * 1000,
  })
}

/** Registra que a loja avisou o cliente agora. */
export function useMarkMaintenanceContacted() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (clientId: string) =>
      (await axios.post(`/api/clients/${clientId}/maintenance/contacted`)).data as { contactedAt: string },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
  })
}
