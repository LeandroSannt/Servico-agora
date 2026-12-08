/** Lógica pura das recomendações do mecânico ao finalizar a OS (sem banco, testável). */

export const RECOMMENDATION_MAX_LENGTH = 500

export interface RecommendationPlan {
  save: { equipmentId: string; text: string }[]
  /** Equipamentos cuja recomendação desta OS deve sair (o mecânico apagou o texto) */
  remove: string[]
}

/**
 * O que gravar e o que apagar a partir do envio do balcão (equipmentId -> texto).
 * Só vale para equipamentos da OS; equipamento ausente do envio fica como está.
 */
export function planRecommendations(
  incoming: Record<string, string>,
  equipmentIds: string[]
): RecommendationPlan {
  const plan: RecommendationPlan = { save: [], remove: [] }
  for (const equipmentId of equipmentIds) {
    if (!(equipmentId in incoming)) continue
    const text = incoming[equipmentId].trim()
    if (text) plan.save.push({ equipmentId, text })
    else plan.remove.push(equipmentId)
  }
  return plan
}
