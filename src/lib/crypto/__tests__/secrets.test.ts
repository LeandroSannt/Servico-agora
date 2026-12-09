import { describe, it, expect, beforeEach } from 'vitest'
import { encryptSecret, decryptSecret, secretLast4 } from '../secrets'

describe('segredos cifrados', () => {
  beforeEach(() => {
    process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
  })

  it('cifra e decifra; dois cifrados do mesmo texto diferem', () => {
    const a = encryptSecret('$aact_abc'), b = encryptSecret('$aact_abc')
    expect(a).not.toBe(b); expect(a.startsWith('v1:')).toBe(true); expect(a).not.toContain('aact')
    expect(decryptSecret(a)).toBe('$aact_abc')
  })
  it('dado adulterado não decifra', () => {
    const a = encryptSecret('x')
    expect(() => decryptSecret(a.slice(0, -2) + 'AA')).toThrow()
  })
  it('sem chave válida, erro claro', () => {
    process.env.SECRETS_ENCRYPTION_KEY = 'curta'
    expect(() => encryptSecret('x')).toThrow(/SECRETS_ENCRYPTION_KEY/)
  })
  it('secretLast4', () => expect(secretLast4('abcdef123')).toBe('f123'))
})
