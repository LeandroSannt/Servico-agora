import { describe, it, expect } from 'vitest'
import { signupSchema, samePhone, createRateLimiter } from '../client-signup'

const valid = {
  name: '  Ana Souza ',
  email: ' Ana@Exemplo.com ',
  phone: '(85) 99999-0000',
  password: 'segredo1',
  confirmPassword: 'segredo1',
  storeId: 'st1',
}

describe('signupSchema', () => {
  it('normaliza nome, email (minúsculo) e telefone (só dígitos)', () => {
    expect(signupSchema.parse(valid)).toMatchObject({
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      phone: '85999990000',
      storeId: 'st1',
    })
  })

  it('exige telefone com DDD', () => {
    const r = signupSchema.safeParse({ ...valid, phone: '99999-0000' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('Informe o telefone com DDD.')
  })

  it('exige senha de pelo menos 6 caracteres e confirmação igual', () => {
    expect(signupSchema.safeParse({ ...valid, password: '12345', confirmPassword: '12345' }).success).toBe(false)
    const r = signupSchema.safeParse({ ...valid, confirmPassword: 'outra-senha' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].message).toBe('As senhas não conferem.')
  })

  it('recusa email inválido, nome curto e loja vazia', () => {
    expect(signupSchema.safeParse({ ...valid, email: 'ana@' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...valid, storeId: '' }).success).toBe(false)
  })
})

describe('samePhone', () => {
  it('compara só os dígitos, com ou sem máscara', () => {
    expect(samePhone('(85) 99999-0000', '85999990000')).toBe(true)
    expect(samePhone('85999990000', '85999990001')).toBe(false)
  })

  it('ignora o código do país', () => {
    expect(samePhone('+55 85 99999-0000', '85999990000')).toBe(true)
  })

  it('telefone vazio nunca é igual a outro', () => {
    expect(samePhone('', '')).toBe(false)
  })
})

describe('createRateLimiter', () => {
  it('libera até o limite e bloqueia o excedente dentro da janela', () => {
    const allow = createRateLimiter(3, 60_000)
    expect([allow('ip', 0), allow('ip', 1), allow('ip', 2), allow('ip', 3)]).toEqual([true, true, true, false])
  })

  it('volta a liberar quando a janela passa, e conta cada origem em separado', () => {
    const allow = createRateLimiter(1, 60_000)
    expect(allow('a', 0)).toBe(true)
    expect(allow('a', 59_999)).toBe(false)
    expect(allow('b', 59_999)).toBe(true)
    expect(allow('a', 60_001)).toBe(true)
  })
})
