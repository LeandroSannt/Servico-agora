import { describe, it, expect } from 'vitest'
import { SESSION_MAX_AGE_SECONDS, shouldRenewSession } from '../session-policy'
import { requestBaseUrl } from '../request-base-url'
import { decideStravaLink } from '../strava-link'

describe('shouldRenewSession', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const issuedSecondsAgo = (s: number) => Math.floor(now / 1000) - s

  it('a sessão dura 30 dias', () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(30 * 24 * 60 * 60)
  })

  it('não renova sessão emitida há menos de um dia', () => {
    expect(shouldRenewSession(issuedSecondsAgo(60), now)).toBe(false)
    expect(shouldRenewSession(issuedSecondsAgo(23 * 3600), now)).toBe(false)
  })

  it('renova a partir de um dia de uso, para quem usa não ser deslogado aos 30 dias', () => {
    expect(shouldRenewSession(issuedSecondsAgo(24 * 3600), now)).toBe(true)
    expect(shouldRenewSession(issuedSecondsAgo(29 * 24 * 3600), now)).toBe(true)
  })

  it('token sem data de emissão é renovado', () => {
    expect(shouldRenewSession(undefined, now)).toBe(true)
  })
})

describe('requestBaseUrl', () => {
  const req = (url: string, headers: Record<string, string> = {}) => ({ url, headers: new Headers(headers) })

  it('sem proxy usa a origem da própria requisição', () => {
    expect(requestBaseUrl(req('http://localhost:3001/api/cliente/logout'))).toBe('http://localhost:3001')
  })

  it('atrás de proxy usa o host público encaminhado', () => {
    expect(
      requestBaseUrl(
        req('http://localhost:3001/api/cliente/logout', {
          'x-forwarded-host': 'servicoagora.com.br',
          'x-forwarded-proto': 'https',
        })
      )
    ).toBe('https://servicoagora.com.br')
  })

  it('host encaminhado sem protocolo assume https', () => {
    expect(requestBaseUrl(req('http://localhost:3001/x', { 'x-forwarded-host': 'exemplo.app' }))).toBe(
      'https://exemplo.app'
    )
  })
})

describe('decideStravaLink', () => {
  const logged = (stravaAthleteId: number | null) => ({ id: 'c1', stravaAthleteId })

  it('vincula quando a conta Strava está livre e o cliente ainda não tem Strava', () => {
    expect(decideStravaLink(logged(null), 111, null)).toBe('link')
  })

  it('reconecta quando é a mesma conta Strava do próprio cliente', () => {
    expect(decideStravaLink(logged(111), 111, 'c1')).toBe('link')
  })

  it('recusa conta Strava que já pertence a outro cliente', () => {
    expect(decideStravaLink(logged(null), 111, 'c2')).toBe('in_use')
  })

  it('recusa trocar para uma conta Strava diferente da já vinculada', () => {
    expect(decideStravaLink(logged(999), 111, null)).toBe('other_account')
  })
})
