import { z } from 'zod'
import { normalizeTags, MAX_TAGS, MAX_TAG_LENGTH } from '@/lib/equipments/tags'

// Texto opcional: string vazia/espaços vira null (coluna nullable)
const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))

// Ausente = não altera (PATCH) / sem características (POST); presente = substitui o conjunto
const tagsField = z
  .array(z.string().max(MAX_TAG_LENGTH, 'Característica muito longa'))
  .max(MAX_TAGS * 2, 'Características demais')
  .optional()
  .transform((t) => (t ? normalizeTags(t) : undefined))

export const equipmentSchema = z.object({
  name: z.string().trim().min(1, 'Nome do equipamento é obrigatório'),
  brand: optionalText,
  model: optionalText,
  serialNumber: optionalText,
  color: optionalText,
  notes: optionalText,
  tags: tagsField,
})

// PATCH: chave ausente fica ausente (não apaga o campo). Não reutilizar optionalText aqui:
// no Zod 4, .optional() em volta de .nullish().transform() roda o transform e devolve null.
const patchText = z
  .string()
  .trim()
  .nullable()
  .transform((v) => v || null)
  .optional()

export const updateEquipmentSchema = z.object({
  name: z.string().trim().min(1, 'Nome do equipamento é obrigatório').optional(),
  brand: patchText,
  model: patchText,
  serialNumber: patchText,
  color: patchText,
  notes: patchText,
  stravaGearId: patchText,
  isActive: z.boolean().optional(),
  tags: tagsField,
})

export type EquipmentInput = z.input<typeof equipmentSchema>
export type EquipmentData = z.output<typeof equipmentSchema>
export type UpdateEquipmentData = z.output<typeof updateEquipmentSchema>
