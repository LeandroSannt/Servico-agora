/** Perfis que vendem pacote (avulso no cliente ou dentro da OS). Sem dependências: usado no navegador. */
export const PACKAGE_SELLER_ROLES = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'MANAGER'] as const
export const canSellPackages = (role: string) => (PACKAGE_SELLER_ROLES as readonly string[]).includes(role)
