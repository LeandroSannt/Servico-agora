/**
 * Endereço da foto de perfil que o Strava devolve. Quem não tem foto recebe um caminho
 * relativo de imagem padrão ("avatar/athlete/large.png"), que não serve para exibir:
 * só vale endereço https completo.
 */
export function stravaPhotoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null
  try {
    return new URL(value).protocol === 'https:' ? value : null
  } catch {
    return null
  }
}
