'use client'

import { useSession } from 'next-auth/react'
import { canSeeValues } from '@/lib/values-visibility'

/** false para o perfil Funcionário e enquanto a sessão carrega (nunca mostra valor antes de saber o perfil). */
export function useCanSeeValues(): boolean {
  const { data: session } = useSession()
  return canSeeValues(session?.user?.role)
}
