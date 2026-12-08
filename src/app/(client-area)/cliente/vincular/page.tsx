import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getLoggedClientId } from '@/lib/strava/session'

export const metadata = { title: 'Vincular Strava — Área do Cliente' }

export default async function VincularPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  // Quem já está logado vincula o Strava pelo painel, sem passar por esta tela
  if (await getLoggedClientId()) redirect('/cliente')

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
    no_store: 'Configuração da loja indisponível. Entre em contato com a loja.',
    already_linked: 'Este cliente já está vinculado a outra conta Strava.',
    strava_in_use: 'Esta conta Strava já está vinculada a outro cliente.',
    session_expired: 'Sessão expirada. Conecte novamente.',
    invalid_session: 'Dados inválidos. Tente novamente.',
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-gray-50 via-white to-orange-50/40 px-4">
      {/* Decorative top bar */}
      <div className="fixed left-0 right-0 top-0 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

      <div className="w-full max-w-sm">
        {/* Card */}
        <div className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
          {/* Header with Strava branding */}
          <div className="relative bg-gradient-to-br from-[#FC4C02] to-[#e04400] px-6 pb-8 pt-8 text-center text-white">
            {/* Subtle pattern overlay */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  'url("data:image/svg+xml,%3Csvg width=\'40\' height=\'40\' viewBox=\'0 0 40 40\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cpath d=\'M20 30l-7-14h4l3 6 3-6h4z\' fill=\'%23fff\' fill-opacity=\'1\'/%3E%3C/svg%3E")',
                backgroundSize: '40px 40px',
              }}
            />

            <div className="relative">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
                </svg>
              </div>
              <h1 className="text-lg font-bold tracking-tight">
                Olá, {athlete.firstname}!
              </h1>
              <p className="mt-1 text-sm text-white/80">
                Falta pouco para vincular sua conta Strava.
              </p>
            </div>
          </div>

          {/* Form body */}
          <div className="px-6 pb-6 pt-6">
            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
                <svg className="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" />
                </svg>
                <span>{errorMessages[error] || 'Ocorreu um erro. Tente novamente.'}</span>
              </div>
            )}

            <form action="/api/cliente/vincular" method="POST" className="space-y-4">
              <div>
                <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Telefone com DDD
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
                    <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M2 3.5A1.5 1.5 0 013.5 2h1.148a1.5 1.5 0 011.465 1.175l.716 3.223a1.5 1.5 0 01-1.052 1.767l-.933.267c-.41.117-.643.555-.48.95a11.542 11.542 0 006.254 6.254c.395.163.833-.07.95-.48l.267-.933a1.5 1.5 0 011.767-1.052l3.223.716A1.5 1.5 0 0118 15.352V16.5a1.5 1.5 0 01-1.5 1.5H15c-1.149 0-2.263-.15-3.326-.43A13.022 13.022 0 012.43 8.326 13.019 13.019 0 012 5V3.5z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    autoFocus
                    placeholder="(85) 99999-9999"
                    className="block w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:border-[#FC4C02] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
                  />
                </div>
                <p className="mt-1.5 text-xs text-gray-400">
                  Informe o mesmo telefone cadastrado na loja.
                </p>
              </div>

              <button
                type="submit"
                className="group relative w-full overflow-hidden rounded-xl bg-gradient-to-r from-[#FC4C02] to-[#e04400] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-orange-200/50 transition-all hover:shadow-lg hover:shadow-orange-200/60 active:scale-[0.98]"
              >
                <span className="relative flex items-center justify-center gap-2">
                  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M12.586 4.586a2 2 0 112.828 2.828l-3 3a2 2 0 01-2.828 0 1 1 0 00-1.414 1.414 4 4 0 005.656 0l3-3a4 4 0 00-5.656-5.656l-1.5 1.5a1 1 0 101.414 1.414l1.5-1.5zm-5 5a2 2 0 012.828 0 1 1 0 101.414-1.414 4 4 0 00-5.656 0l-3 3a4 4 0 105.656 5.656l1.5-1.5a1 1 0 10-1.414-1.414l-1.5 1.5a2 2 0 11-2.828-2.828l3-3z" clipRule="evenodd" />
                  </svg>
                  Vincular minha conta
                </span>
              </button>
            </form>
          </div>
        </div>

        {/* Footer note */}
        <p className="mt-4 text-center text-xs text-gray-400">
          Seu cadastro será criado automaticamente se ainda não existir.
        </p>
      </div>
    </main>
  )
}
