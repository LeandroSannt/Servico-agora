/** Página inicial da equipe depois do login (todos os perfis da equipe acessam OS). */
export const HOME_AFTER_LOGIN = '/orders'

/**
 * Destino depois do login. Sem callbackUrl, ou com a raiz (o middleware manda `/` quando a
 * pessoa abre o domínio), vai para as OS. Só aceita caminhos do próprio site: um callbackUrl
 * de outro domínio cai na página inicial.
 */
export function postLoginPath(callbackUrl: string | null | undefined, origin: string): string {
  if (!callbackUrl) return HOME_AFTER_LOGIN
  let url: URL
  try {
    url = new URL(callbackUrl, origin)
  } catch {
    return HOME_AFTER_LOGIN
  }
  if (url.origin !== origin) return HOME_AFTER_LOGIN
  if (url.pathname === '/' && !url.search && !url.hash) return HOME_AFTER_LOGIN
  return `${url.pathname}${url.search}${url.hash}`
}
