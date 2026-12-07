import { redirect } from 'next/navigation'
import { getClientSession } from '@/lib/strava/session'

export const metadata = { title: 'Área do Cliente — Login' }

export default async function ClientLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const session = await getClientSession()
  if (session) redirect('/cliente')

  const { error } = await searchParams

  const errorMessages: Record<string, string> = {
    access_denied: 'Acesso negado. Tente novamente.',
    missing_params: 'Parâmetros inválidos. Tente novamente.',
    invalid_state: 'Sessão expirada. Tente novamente.',
    token_exchange: 'Erro ao conectar com o Strava. Tente novamente.',
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Área do Cliente</h1>
          <p className="mt-2 text-sm text-gray-600">
            Conecte seu Strava para ver seus equipamentos, km rodados e histórico de serviços.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {errorMessages[error] || 'Ocorreu um erro. Tente novamente.'}
          </div>
        )}

        <a
          href="/api/cliente/strava"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#FC4C02] px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#e04400]"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
          </svg>
          Conectar com Strava
        </a>

        <p className="text-xs text-gray-500">
          Seus dados do Strava são usados apenas para exibir km dos equipamentos e atividades recentes.
        </p>
      </div>
    </main>
  )
}
