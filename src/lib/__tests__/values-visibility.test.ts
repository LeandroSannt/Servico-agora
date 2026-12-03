import { describe, expect, it } from 'vitest'
import { canSeeValues } from '../values-visibility'

describe('canSeeValues', () => {
  it('esconde valores do Funcionário', () => {
    expect(canSeeValues('EMPLOYEE')).toBe(false)
  })

  it('mostra valores para gerente e admins', () => {
    expect(canSeeValues('MANAGER')).toBe(true)
    expect(canSeeValues('COMPANY_ADMIN')).toBe(true)
    expect(canSeeValues('SUPER_ADMIN')).toBe(true)
  })

  it('esconde enquanto o perfil é desconhecido', () => {
    expect(canSeeValues(undefined)).toBe(false)
    expect(canSeeValues(null)).toBe(false)
    expect(canSeeValues('')).toBe(false)
  })
})
