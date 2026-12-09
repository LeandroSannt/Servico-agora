import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/billing/service', () => ({ sendFinalWarnings: vi.fn() }))

import { sendFinalWarnings } from '@/lib/billing/service'
import { POST } from '@/app/api/cron/billing-reminders/route'

const req = (auth?: string) =>
  new Request('http://localhost/api/cron/billing-reminders', { method: 'POST', headers: auth ? { authorization: auth } : {} })

const original = process.env.CRON_SECRET
beforeEach(() => {
  vi.clearAllMocks()
  process.env.CRON_SECRET = 'segredo'
  vi.mocked(sendFinalWarnings).mockResolvedValue({ sent: 3 })
})
afterEach(() => {
  if (original === undefined) delete process.env.CRON_SECRET
  else process.env.CRON_SECRET = original
})

describe('POST /api/cron/billing-reminders', () => {
  it('sem cabeçalho → 401', async () => {
    expect((await POST(req())).status).toBe(401)
    expect(sendFinalWarnings).not.toHaveBeenCalled()
  })
  it('bearer errado → 401', async () => {
    expect((await POST(req('Bearer outro'))).status).toBe(401)
  })
  it('segredo vazio → 401 com qualquer bearer', async () => {
    process.env.CRON_SECRET = ''
    expect((await POST(req('Bearer '))).status).toBe(401)
    expect((await POST(req('Bearer x'))).status).toBe(401)
    expect(sendFinalWarnings).not.toHaveBeenCalled()
  })
  it('bearer correto → 200 { sent }', async () => {
    const res = await POST(req('Bearer segredo'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ sent: 3 })
  })
})
