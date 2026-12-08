import { redirect } from 'next/navigation'
import prisma from '@/lib/prisma'
import { getLoggedClientId } from '@/lib/strava/session'
import SignupForm from '@/components/cliente/SignupForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Criar cadastro — Área do Cliente' }

export default async function ClientSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ loja?: string }>
}) {
  if (await getLoggedClientId()) redirect('/cliente')

  const { loja } = await searchParams
  const stores = await prisma.store.findMany({
    where: { isActive: true, company: { isActive: true } },
    select: { id: true, name: true, city: true, state: true },
    orderBy: { name: 'asc' },
  })
  const options = stores.map((s) => ({
    id: s.id,
    label: [s.name, [s.city, s.state].filter(Boolean).join('/')].filter(Boolean).join(' — '),
  }))

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-gray-50 via-white to-orange-50/40 px-4 py-10">
      <div className="fixed left-0 right-0 top-0 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

      <div className="w-full max-w-md">
        <div className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
          <div className="px-6 pb-2 pt-8 text-center">
            <h1 className="text-lg font-bold tracking-tight text-gray-900">Criar cadastro</h1>
            <p className="mt-1 text-sm text-gray-500">
              Para quem ainda não é cliente da loja. Você acompanha suas ordens de serviço e a manutenção das suas
              bikes.
            </p>
          </div>

          <div className="px-6 pb-6 pt-4">
            {options.length === 0 ? (
              <p className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800">
                O cadastro está indisponível no momento. Fale com a loja.
              </p>
            ) : (
              <SignupForm stores={options} initialStoreId={loja} />
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-gray-500">
          Já é cliente da loja?{' '}
          <a href="/cliente/definir-senha" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
            Defina sua senha
          </a>{' '}
          ·{' '}
          <a href="/cliente/login" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
            Fazer login
          </a>
        </p>
      </div>
    </main>
  )
}
