/**
 * Equipamento cadastrado pelo próprio cliente na área do cliente. Lógica pura.
 * É o mesmo cadastro que a loja usa: o que o cliente cria aparece para a loja e vice-versa.
 */
import { z } from 'zod'

/** Teto de equipamentos ativos por cliente (evita cadastro em massa por engano ou abuso) */
export const MAX_CLIENT_EQUIPMENTS = 20

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, 'Texto muito longo')
    .nullish()
    .transform((v) => (v ? v : null))

export const clientEquipmentSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do equipamento').max(80, 'Nome muito longo'),
  brand: optionalText(60),
  model: optionalText(60),
  /** Bike do Strava de onde vem o km; vazio = equipamento sem km automático */
  stravaGearId: optionalText(40),
})

export type ClientEquipmentData = z.output<typeof clientEquipmentSchema>

export interface StravaBikeOption {
  id: string
  name: string
  distanceKm: number
}

/**
 * Bikes do Strava (do cache do cliente) que ainda não estão ligadas a nenhum equipamento:
 * são as que o cliente pode escolher ao cadastrar ou vincular. Fora as aposentadas e o que
 * não é bike (no Strava o id de bike começa com "b"; tênis começa com "g").
 */
export function unlinkedStravaBikes(
  cachedGear: unknown,
  equipments: { stravaGearId: string | null }[]
): StravaBikeOption[] {
  if (!Array.isArray(cachedGear)) return []
  const linked = new Set(equipments.map((e) => e.stravaGearId).filter(Boolean))
  return cachedGear.flatMap((g) => {
    if (!g || typeof g.id !== 'string' || !g.id.startsWith('b')) return []
    if (g.retired === true || linked.has(g.id)) return []
    return [
      {
        id: g.id,
        name: typeof g.name === 'string' && g.name ? g.name : 'Bike',
        distanceKm: typeof g.distance === 'number' ? Math.round(g.distance / 1000) : 0,
      },
    ]
  })
}
