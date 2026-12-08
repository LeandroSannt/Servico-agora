'use client'

import { useResolveRecommendation } from '@/hooks/api/use-client-dashboard'
import { bookRecommendationMessage, whatsappTextLink } from '@/lib/strava/maintenance-messages'

interface Recommendation {
  id: string
  equipmentName: string
  text: string
  orderNumber: string
  createdAt: string
}

interface Props {
  recommendations: Recommendation[]
  clientName: string
  /** Telefone da loja para o "Agendar na loja"; sem ele o botão não aparece */
  storePhone: string | null
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })

/** Recomendações que o mecânico deixou ao finalizar uma OS, até o cliente marcar como resolvidas. */
export default function ShopRecommendations({ recommendations, clientName, storePhone }: Props) {
  const resolve = useResolveRecommendation()
  if (recommendations.length === 0) return null

  return (
    <section className="overflow-hidden rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="flex items-center gap-3 bg-gradient-to-r from-gray-900 to-gray-800 px-5 py-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-base">
          <span aria-hidden>🔧</span>
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-bold text-white">Recomendações da oficina</h2>
          <p className="text-xs text-gray-300">
            {recommendations.length === 1
              ? 'O mecânico deixou 1 recado para você'
              : `O mecânico deixou ${recommendations.length} recados para você`}
          </p>
        </div>
      </div>

      <ul className="divide-y divide-gray-100">
        {recommendations.map((r) => {
          const resolving = resolve.isPending && resolve.variables === r.id
          const bookLink = whatsappTextLink(
            storePhone,
            bookRecommendationMessage(clientName, r.equipmentName, r.orderNumber, r.text)
          )
          return (
            <li key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-gray-900">{r.equipmentName}</h3>
                <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{r.text}</p>
                <p className="mt-1.5 text-xs text-gray-400">
                  OS #{r.orderNumber} · {formatDate(r.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 self-start">
                {bookLink && (
                  <a
                    href={bookLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-green-700"
                  >
                    Agendar na loja
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => resolve.mutate(r.id)}
                  disabled={resolve.isPending}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {resolving ? 'Salvando…' : 'Já resolvi'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      {resolve.isError && (
        <p className="border-t border-gray-100 px-5 py-3 text-xs text-red-600">
          Não foi possível salvar. Tente de novo.
        </p>
      )}
    </section>
  )
}
