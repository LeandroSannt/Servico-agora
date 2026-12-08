import { describe, it, expect } from 'vitest'
import { denyIfNoStoreAccess } from '../store-access'
import type { AuthUser } from '@/lib/auth-utils'

const user = (role: AuthUser['role'], companyId: string | null, storeId: string | null): AuthUser => ({
  id: 'u1',
  name: 'Teste',
  email: 't@local.test',
  role,
  companyId,
  storeId,
})
const store = { id: 'st1', companyId: 'co1' }

describe('denyIfNoStoreAccess', () => {
  it('super admin acessa qualquer loja', () => {
    expect(denyIfNoStoreAccess(user('SUPER_ADMIN', null, null), store)).toBeNull()
  })

  it('admin da empresa acessa só as lojas da própria empresa', () => {
    expect(denyIfNoStoreAccess(user('COMPANY_ADMIN', 'co1', null), store)).toBeNull()
    expect(denyIfNoStoreAccess(user('COMPANY_ADMIN', 'co2', null), store)?.status).toBe(403)
    expect(denyIfNoStoreAccess(user('COMPANY_ADMIN', null, null), store)?.status).toBe(403)
  })

  it('gerente e funcionário acessam só a própria loja, mesmo dentro da empresa', () => {
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      expect(denyIfNoStoreAccess(user(role, 'co1', 'st1'), store)).toBeNull()
      expect(denyIfNoStoreAccess(user(role, 'co1', 'st2'), store)?.status).toBe(403)
      expect(denyIfNoStoreAccess(user(role, 'co1', null), store)?.status).toBe(403)
    }
  })
})
