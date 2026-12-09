import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import {
  exchangeCodeForTokens,
  isAthleteLimitError,
  revokeStravaAuthorization,
  StravaTokenError,
} from '../api'

const LIMIT_BODY = JSON.stringify({
  message: 'Limit of connected athletes exceeded',
  errors: [{ resource: 'Application', field: '', code: 'limit exceeded' }],
})

function jsonResponse(status: number, body: unknown) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

beforeEach(() => {
  process.env.STRAVA_CLIENT_ID = '123'
  process.env.STRAVA_CLIENT_SECRET = 'segredo'
  process.env.STRAVA_REDIRECT_URI = 'http://localhost:3001/api/cliente/strava/callback'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('exchangeCodeForTokens', () => {
  it('lança StravaTokenError com o status e o corpo da resposta', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(403, LIMIT_BODY)))

    const err = await exchangeCodeForTokens('abc').catch((e) => e)

    expect(err).toBeInstanceOf(StravaTokenError)
    expect(err.status).toBe(403)
    expect(err.body).toBe(LIMIT_BODY)
  })
})

describe('isAthleteLimitError', () => {
  it('reconhece o 403 de limite de atletas conectados', () => {
    expect(isAthleteLimitError(new StravaTokenError('x', 403, LIMIT_BODY))).toBe(true)
  })

  it('não confunde outros 403 nem outros erros', () => {
    expect(isAthleteLimitError(new StravaTokenError('x', 403, '{"message":"Forbidden"}'))).toBe(false)
    expect(isAthleteLimitError(new StravaTokenError('x', 400, LIMIT_BODY))).toBe(false)
    expect(isAthleteLimitError(new Error('Limit of connected athletes exceeded'))).toBe(false)
    expect(isAthleteLimitError(undefined)).toBe(false)
  })
})

describe('revokeStravaAuthorization', () => {
  const now = new Date('2026-12-09T12:00:00Z')

  it('com token válido, chama o deauthorize do Strava com esse token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { access_token: 'tok' }))
    vi.stubGlobal('fetch', fetchMock)

    await revokeStravaAuthorization(
      { accessToken: 'tok', refreshToken: 'ref', expiresAt: new Date('2026-12-09T15:00:00Z') },
      now
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://www.strava.com/oauth/deauthorize')
    expect(init.method).toBe('POST')
    expect(String(init.body)).toBe('access_token=tok')
  })

  it('com token vencido, renova antes e revoga com o token novo', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { access_token: 'novo', refresh_token: 'ref2', expires_at: 0, athlete: { id: 1 } })
      )
      .mockResolvedValueOnce(jsonResponse(200, { access_token: 'novo' }))
    vi.stubGlobal('fetch', fetchMock)

    await revokeStravaAuthorization(
      { accessToken: 'velho', refreshToken: 'ref', expiresAt: new Date('2026-12-09T11:00:00Z') },
      now
    )

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.strava.com/oauth/token')
    expect(fetchMock.mock.calls[1][0]).toBe('https://www.strava.com/oauth/deauthorize')
    expect(String(fetchMock.mock.calls[1][1].body)).toBe('access_token=novo')
  })

  it('trata 401 do deauthorize como já revogado (o atleta tirou o acesso pelo Strava)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(401, '{"message":"Authorization Error"}')))

    await expect(
      revokeStravaAuthorization(
        { accessToken: 'tok', refreshToken: 'ref', expiresAt: new Date('2026-12-09T15:00:00Z') },
        now
      )
    ).resolves.toBeUndefined()
  })

  it('lança quando o Strava responde outro erro, para quem chama registrar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, 'erro')))

    await expect(
      revokeStravaAuthorization(
        { accessToken: 'tok', refreshToken: 'ref', expiresAt: new Date('2026-12-09T15:00:00Z') },
        now
      )
    ).rejects.toThrow('Strava deauthorize failed: 500')
  })
})
