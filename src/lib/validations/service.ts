import { z } from 'zod'
import { MAINTENANCE_INTERVALS } from '@/lib/strava/maintenance-intervals'

const COMPONENT_KEYS = MAINTENANCE_INTERVALS.map((i) => i.key)

// Aceita string ou número e transforma para número
const priceSchema = z.union([
  z.string().transform((val) => parseFloat(val) || 0),
  z.number(),
]).pipe(z.number().min(0, 'Preço deve ser maior ou igual a zero'))

export const serviceSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres'),
  description: z.string().optional(),
  price: priceSchema,
  storeId: z.string().min(1, 'Loja é obrigatória'),
  isActive: z.boolean(),
  // Componentes da bike que o serviço renova (sem duplicados)
  renewsComponents: z
    .array(z.string().refine((k) => COMPONENT_KEYS.includes(k), 'Componente inválido'))
    .transform((keys) => Array.from(new Set(keys)))
    .optional(),
})

// Tipo de entrada do formulário (pode receber string ou number)
export type ServiceFormData = {
  name: string
  description?: string
  price: number
  storeId: string
  isActive: boolean
  renewsComponents?: string[]
}
