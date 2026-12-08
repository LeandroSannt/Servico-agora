import { redirect } from 'next/navigation'
import { getLoggedClientId } from '@/lib/strava/session'

export const metadata = { title: 'Definir Senha — Área do Cliente' }

export default async function DefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>
}) {
  if (await getLoggedClientId()) redirect('/cliente')

  const { error, success } = await searchParams

  const errorMessages: Record<string, string> = {
    missing_fields: 'Preencha todos os campos.',
    not_found: 'Nenhum cliente encontrado com esse email e telefone. Se você ainda não é cliente da loja, crie seu cadastro.',
    weak_password: 'A senha deve ter pelo menos 6 caracteres.',
    mismatch: 'As senhas não conferem.',
    already_set: 'Você já possui uma senha. Use o login normal.',
    server_error: 'Erro interno. Tente novamente.',
  }

  const inputClass =
    'block w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:border-[#FC4C02] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20'

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-gray-50 via-white to-orange-50/40 px-4">
      <div className="fixed left-0 right-0 top-0 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

      <div className="w-full max-w-sm">
        <div className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
          {/* Header */}
          <div className="px-6 pb-2 pt-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-gray-800 to-gray-900 text-white shadow-md shadow-gray-300/50">
              <svg className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 1a4.5 4.5 0 00-4.5 4.5V9H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-.5V5.5A4.5 4.5 0 0010 1zm3 8V5.5a3 3 0 10-6 0V9h6z" clipRule="evenodd" />
              </svg>
            </div>
            <h1 className="text-lg font-bold tracking-tight text-gray-900">Primeiro acesso</h1>
            <p className="mt-1 text-sm text-gray-500">
              Informe seu email e telefone cadastrados na loja para definir sua senha.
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

            {success && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-green-100 bg-green-50 p-3 text-sm text-green-700">
                <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" />
                </svg>
                <span>
                  Senha definida com sucesso!{' '}
                  <a href="/cliente/login" className="font-medium text-green-800 underline">
                    Fazer login
                  </a>
                </span>
              </div>
            )}

            {!success && (
              <form action="/api/cliente/definir-senha" method="POST" className="space-y-3">
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Email
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    placeholder="seu@email.com"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Telefone (com DDD)
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    placeholder="(85) 99999-9999"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Nova senha
                  </label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Mínimo 6 caracteres"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="confirmPassword" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Confirmar senha
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Repita a senha"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.98]"
                >
                  Definir senha
                </button>
              </form>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-gray-400">
          Já tem senha?{' '}
          <a href="/cliente/login" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
            Fazer login
          </a>{' '}
          · Ainda não é cliente?{' '}
          <a href="/cliente/cadastro" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
            Criar cadastro
          </a>
        </p>
      </div>
    </main>
  )
}
