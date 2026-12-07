import { redirect } from 'next/navigation'
import { getClientSession } from '@/lib/strava/session'
import LoginForm from '@/components/cliente/LoginForm'

export const metadata = { title: 'Área do Cliente — Login' }

export default async function ClientLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const session = await getClientSession()
  if (session) redirect('/cliente')

  const { error } = await searchParams

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Área do Cliente</h1>
          <p className="mt-2 text-sm text-gray-600">
            Acompanhe seus equipamentos, km rodados e histórico de serviços.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {
              {
                access_denied: 'Acesso negado. Tente novamente.',
                missing_params: 'Parâmetros inválidos. Tente novamente.',
                invalid_state: 'Sessão expirada. Tente novamente.',
                token_exchange: 'Erro ao conectar com o Strava. Tente novamente.',
                invalid_credentials: 'Email ou senha incorretos.',
                missing_fields: 'Preencha email e senha.',
                no_password: 'Você ainda não definiu uma senha.',
                server_error: 'Erro interno. Tente novamente.',
              }[error] || 'Ocorreu um erro. Tente novamente.'
            }
          </div>
        )}

        <LoginForm />

        <p className="text-xs text-gray-500">
          Seus dados do Strava são usados apenas para exibir km dos equipamentos e atividades recentes.
        </p>
      </div>
    </main>
  )
}
