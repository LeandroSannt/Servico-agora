import { redirect } from 'next/navigation'
import { getClientSession } from '@/lib/strava/session'

export const metadata = { title: 'Definir Senha — Área do Cliente' }

export default async function DefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>
}) {
  const session = await getClientSession()
  if (session) redirect('/cliente')

  const { error, success } = await searchParams

  const errorMessages: Record<string, string> = {
    missing_fields: 'Preencha todos os campos.',
    not_found: 'Nenhum cliente encontrado com esse email e telefone.',
    weak_password: 'A senha deve ter pelo menos 6 caracteres.',
    mismatch: 'As senhas não conferem.',
    already_set: 'Você já possui uma senha. Use o login normal.',
    server_error: 'Erro interno. Tente novamente.',
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-xl font-bold text-gray-900">Primeiro acesso</h1>
          <p className="mt-1 text-sm text-gray-600">
            Informe seu email e telefone cadastrados na loja para definir sua senha.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {errorMessages[error] || 'Ocorreu um erro. Tente novamente.'}
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            Senha definida com sucesso!{' '}
            <a href="/cliente/login" className="font-medium underline">
              Fazer login
            </a>
          </div>
        )}

        {!success && (
          <form action="/api/cliente/definir-senha" method="POST" className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                placeholder="seu@email.com"
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
                Telefone (com DDD)
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                required
                placeholder="(85) 99999-9999"
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                Nova senha
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                minLength={6}
                placeholder="Mínimo 6 caracteres"
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700">
                Confirmar senha
              </label>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                placeholder="Repita a senha"
                className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Definir senha
            </button>
          </form>
        )}

        <p className="text-center text-xs text-gray-500">
          Já tem senha?{' '}
          <a href="/cliente/login" className="font-medium text-blue-600 hover:text-blue-800">
            Fazer login
          </a>
        </p>
      </div>
    </main>
  )
}
