import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export const metadata = { title: 'Vincular Strava — Área do Cliente' }

export default async function VincularPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const store = await cookies()
  const athleteRaw = store.get('strava-athlete')?.value

  if (!athleteRaw) redirect('/cliente/login')

  let athlete: { firstname: string; lastname: string }
  try {
    athlete = JSON.parse(athleteRaw)
  } catch {
    redirect('/cliente/login')
  }

  const { error } = await searchParams

  const errorMessages: Record<string, string> = {
    invalid_phone: 'Informe um telefone válido com DDD.',
    not_found: 'Nenhum cliente encontrado com esse telefone. Peça à loja para cadastrá-lo.',
    already_linked: 'Este cliente já está vinculado a outra conta Strava.',
    strava_in_use: 'Esta conta Strava já está vinculada a outro cliente.',
    session_expired: 'Sessão expirada. Conecte novamente.',
    invalid_session: 'Dados inválidos. Tente novamente.',
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-orange-50">
            <svg className="h-8 w-8 text-[#FC4C02]" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Vincular conta</h1>
          <p className="mt-1 text-sm text-gray-600">
            Olá, <strong>{athlete.firstname} {athlete.lastname}</strong>!
            Para vincular seu Strava, informe o telefone cadastrado na loja.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {errorMessages[error] || 'Ocorreu um erro. Tente novamente.'}
          </div>
        )}

        <form action="/api/cliente/vincular" method="POST" className="space-y-4">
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
          <button
            type="submit"
            className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            Vincular minha conta
          </button>
        </form>

        <p className="text-center text-xs text-gray-500">
          Não tem cadastro?{' '}
          <span className="font-medium">Peça à loja para cadastrá-lo primeiro.</span>
        </p>
      </div>
    </main>
  )
}
