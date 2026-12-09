'use client'

import { QueryCache, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { isSubscriptionBlockedError } from '@/lib/billing/blocked-error'

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient]: [QueryClient, unknown] = useState(
    () =>
      new QueryClient({
        // Bloqueio no meio da sessão: refaz o status para o BillingGate redirecionar na hora
        queryCache: new QueryCache({
          onError: (error) => {
            if (isSubscriptionBlockedError(error)) queryClient.invalidateQueries({ queryKey: ['billing-status'] })
          },
        }),
        mutationCache: new MutationCache({
          onError: (error) => {
            if (isSubscriptionBlockedError(error)) queryClient.invalidateQueries({ queryKey: ['billing-status'] })
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minuto
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => !isSubscriptionBlockedError(error) && failureCount < 1,
          },
        },
      })
  )

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
