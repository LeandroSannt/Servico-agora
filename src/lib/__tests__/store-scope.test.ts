import { describe, it, expect } from 'vitest'
import { storeScopeWhere } from '../store-scope'

describe('storeScopeWhere', () => {
  const user = { companyId: 'co1', storeId: 'st1' }

  it('SUPER_ADMIN vê tudo e pode filtrar por loja', () => {
    expect(storeScopeWhere({ ...user, role: 'SUPER_ADMIN' })).toEqual({})
    expect(storeScopeWhere({ ...user, role: 'SUPER_ADMIN' }, 'st9')).toEqual({ storeId: 'st9' })
  })

  it('COMPANY_ADMIN fica na própria empresa, mesmo pedindo uma loja', () => {
    expect(storeScopeWhere({ ...user, role: 'COMPANY_ADMIN' })).toEqual({ store: { companyId: 'co1' } })
    expect(storeScopeWhere({ ...user, role: 'COMPANY_ADMIN' }, 'st9')).toEqual({
      store: { companyId: 'co1' },
      storeId: 'st9',
    })
  })

  it('MANAGER e EMPLOYEE veem os cadastros de todas as lojas da empresa, ignorando a loja pedida', () => {
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      expect(storeScopeWhere({ ...user, role })).toEqual({ store: { companyId: 'co1' } })
      expect(storeScopeWhere({ ...user, role }, 'st9')).toEqual({ store: { companyId: 'co1' } })
    }
  })

  it('a empresa da loja em uso restringe, mas nunca amplia', () => {
    expect(storeScopeWhere({ ...user, role: 'SUPER_ADMIN' }, null, 'co7')).toEqual({ store: { companyId: 'co7' } })
    expect(storeScopeWhere({ ...user, role: 'EMPLOYEE' }, null, 'co1')).toEqual({ store: { companyId: 'co1' } })
    expect(storeScopeWhere({ ...user, role: 'COMPANY_ADMIN' }, null, 'co7')).toEqual({ store: { companyId: '__none__' } })
  })

  it('sem empresa ou loja vinculada não enxerga nada (nunca tudo)', () => {
    expect(storeScopeWhere({ role: 'COMPANY_ADMIN', companyId: null, storeId: null })).toEqual({ storeId: '__none__' })
    for (const role of ['MANAGER', 'EMPLOYEE'] as const) {
      expect(storeScopeWhere({ role, companyId: null, storeId: null })).toEqual({ storeId: '__none__' })
      expect(storeScopeWhere({ role, companyId: null, storeId: 'st1' })).toEqual({ storeId: 'st1' })
    }
  })
})
