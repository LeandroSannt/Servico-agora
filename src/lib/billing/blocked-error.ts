// Detecta a resposta 402 SUBSCRIPTION_BLOCKED de requisições (axios) sem depender do axios.
export function isSubscriptionBlockedError(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { code?: string } } } | null)?.response
  return response?.status === 402 && response?.data?.code === 'SUBSCRIPTION_BLOCKED'
}
