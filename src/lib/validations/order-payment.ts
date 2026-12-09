import { z } from 'zod'

export const createOrderChargeSchema = z.object({
  method: z.enum(['PIX', 'CREDIT_CARD'], { message: 'Forma de pagamento inválida' }),
  installments: z.coerce.number().int().min(1).max(12).optional(),
  document: z.string().trim().optional(),
})
