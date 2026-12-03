/**
 * Perfil Funcionário não vê valores (preços, totais, faturamento) na interface.
 * Só esconde no frontend: as APIs continuam devolvendo os valores e os formulários
 * seguem enviando os preços (do catálogo ou os já gravados) sem exibi-los.
 */
export function canSeeValues(role: string | null | undefined): boolean {
  return !!role && role !== 'EMPLOYEE'
}
