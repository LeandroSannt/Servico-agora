import { z } from 'zod'
import { todayInSaoPaulo } from '@/lib/billing/dates'
import { SUBSCRIPTION_CYCLES } from '@/lib/asaas/types'

// Valor em reais com no máximo 2 casas decimais
const monthlyValueSchema = z
  .number('Valor inválido')
  .positive('Valor deve ser maior que zero')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use no máximo 2 casas decimais')

// 'YYYY-MM-DD' real e não anterior a hoje (São Paulo)
const grantDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
  .refine((s) => new Date(`${s}T00:00:00.000Z`).toISOString().slice(0, 10) === s, 'Data inválida')
  .refine((s) => s >= todayInSaoPaulo(new Date()), 'A data não pode ser anterior a hoje')

export const createSubscriptionSchema = z.object({
  monthlyValue: monthlyValueSchema,
  dueDay: z.number('Dia de vencimento inválido').int('Dia de vencimento deve ser inteiro').min(1, 'Dia de vencimento deve ser de 1 a 28').max(28, 'Dia de vencimento deve ser de 1 a 28'),
  billingType: z.enum(['UNDEFINED', 'CREDIT_CARD']),
  cycle: z.enum(SUBSCRIPTION_CYCLES, 'Ciclo inválido').default('MONTHLY'),
})

export const subscriptionActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('changeValue'), monthlyValue: monthlyValueSchema }),
  z.object({ action: z.literal('block') }),
  z.object({ action: z.literal('unblock') }),
  z.object({ action: z.literal('grant'), until: grantDateSchema }),
  z.object({ action: z.literal('revokeGrant') }),
  z.object({ action: z.literal('sync') }),
])

export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>
export type SubscriptionActionInput = z.infer<typeof subscriptionActionSchema>
