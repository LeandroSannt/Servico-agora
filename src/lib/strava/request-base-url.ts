/**
 * Endereço público do site para montar redirecionamentos: atrás de proxy (produção, túnel)
 * vale o host encaminhado, não o endereço interno em que o Next escuta.
 */
export function requestBaseUrl(request: { headers: Headers; url: string }): string {
  const forwardedHost = request.headers.get('x-forwarded-host')
  if (!forwardedHost) return new URL('/', request.url).origin
  return `${request.headers.get('x-forwarded-proto') || 'https'}://${forwardedHost}`
}
