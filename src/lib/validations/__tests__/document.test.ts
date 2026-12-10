import { describe, it, expect } from 'vitest'
import { isValidCpfCnpj } from '../document'

describe('isValidCpfCnpj', () => {
  it('CPF e CNPJ válidos e inválidos', () => {
    expect(isValidCpfCnpj('529.982.247-25')).toBe(true)
    expect(isValidCpfCnpj('52998224724')).toBe(false)
    expect(isValidCpfCnpj('111.111.111-11')).toBe(false)
    expect(isValidCpfCnpj('11.222.333/0001-81')).toBe(true)
    expect(isValidCpfCnpj('11222333000180')).toBe(false)
    expect(isValidCpfCnpj('123')).toBe(false)
  })
})
