/** A sessão da área do cliente dura 30 dias sem uso. */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

/** Depois de um dia a sessão é reemitida no próximo acesso, então quem usa não é deslogado. */
export const SESSION_RENEW_AFTER_SECONDS = 24 * 60 * 60

export function shouldRenewSession(issuedAtSeconds: number | undefined, nowMs: number = Date.now()): boolean {
  if (!issuedAtSeconds) return true
  return nowMs / 1000 - issuedAtSeconds >= SESSION_RENEW_AFTER_SECONDS
}
