import { redirect } from 'next/navigation'
import { getLoggedClientId } from '@/lib/strava/session'
import LoginForm from '@/components/cliente/LoginForm'

export const metadata = { title: 'Área do Cliente — Login' }

export default async function ClientLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  if (await getLoggedClientId()) redirect('/cliente')

  const { error } = await searchParams

  const errorMessages: Record<string, string> = {
    access_denied: 'Acesso negado. Tente novamente.',
    missing_params: 'Parâmetros inválidos. Tente novamente.',
    invalid_state: 'Sessão expirada. Tente novamente.',
    token_exchange: 'Erro ao conectar com o Strava. Tente novamente.',
    athlete_limit:
      'No momento não dá para entrar pelo Strava. Se você tem senha, entre com email e senha; se não, fale com a loja.',
    invalid_credentials: 'Email ou senha incorretos.',
    missing_fields: 'Preencha email e senha.',
    no_password: 'Você ainda não definiu uma senha.',
    server_error: 'Erro interno. Tente novamente.',
    session_expired: 'Sua sessão expirou. Entre novamente.',
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-gray-50 via-white to-orange-50/40 px-4">
      <div className="fixed left-0 right-0 top-0 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

      <div className="w-full max-w-sm">
        <div className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
          {/* Header */}
          <div className="px-6 pb-2 pt-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#FC4C02] to-[#e04400] text-white shadow-md shadow-orange-200/50">
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 15V3m0 12l-4-4m4 4l4-4" />
                <path d="M2 17l.621 2.485A2 2 0 004.561 21h14.878a2 2 0 001.94-1.515L22 17" />
              </svg>
            </div>
            <h1 className="text-lg font-bold tracking-tight text-gray-900">Área do Cliente</h1>
            <p className="mt-1 text-sm text-gray-500">
              Acompanhe a quilometragem dos seus equipamentos e saiba quando fazer a revisão.
            </p>
          </div>

          {/* Body */}
          <div className="px-6 pb-6 pt-4">
            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
                <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
                </svg>
                <span>{errorMessages[error] || 'Ocorreu um erro. Tente novamente.'}</span>
              </div>
            )}

            <LoginForm />
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-gray-400">
          Seus dados do Strava são usados apenas para exibir km dos equipamentos e atividades recentes.
        </p>
      </div>
    </main>
  )
}
