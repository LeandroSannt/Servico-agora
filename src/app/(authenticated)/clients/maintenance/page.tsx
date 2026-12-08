'use client'

import Link from 'next/link'
import { ArrowLeft, Check, MessageCircle, Wrench } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/Card'
import { useMaintenanceDue, useMarkMaintenanceContacted, type MaintenanceDueClient } from '@/hooks/api'
import { maintenanceReminderMessage, whatsappTextLink } from '@/lib/strava/maintenance-messages'
import { formatPhone } from '@/lib/utils'

const formatKm = (km: number) => Math.round(km).toLocaleString('pt-BR')
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })

function reminderLink(client: MaintenanceDueClient): string | null {
  return whatsappTextLink(
    client.phone,
    maintenanceReminderMessage(
      client.name,
      client.storeName,
      client.bikes.map((b) => ({ name: b.name, components: b.overdue.map((o) => o.label) }))
    )
  )
}

export default function MaintenanceDuePage() {
  const { data: clients = [], isLoading, isError } = useMaintenanceDue()
  const markContacted = useMarkMaintenanceContacted()
  const pending = clients.filter((c) => c.needsContact).length

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <Link
          href="/clients"
          className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Clientes
        </Link>
        <h1 className="mt-2 text-xl font-bold text-gray-900 sm:text-2xl">Manutenção vencida</h1>
        <p className="text-sm text-gray-500 sm:text-base">
          Clientes com Strava vinculado e componente que já passou do intervalo de troca.
          {clients.length > 0 && ` ${pending} de ${clients.length} para avisar.`}
        </p>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-gray-500">Carregando…</CardContent>
        </Card>
      ) : isError ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-red-600">
            Não foi possível carregar a lista. Recarregue a página.
          </CardContent>
        </Card>
      ) : clients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Wrench className="h-8 w-8 text-gray-300" />
            <p className="text-sm font-medium text-gray-900">Ninguém com manutenção vencida</p>
            <p className="max-w-sm text-sm text-gray-500">
              A lista usa o km do Strava de quem vinculou a bike na área do cliente. O km é atualizado quando o
              cliente abre o painel ou quando a loja abre uma OS para ele.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {clients.map((client) => {
            const link = reminderLink(client)
            return (
              <Card key={client.id}>
                <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <Link
                        href={`/clients/${client.id}`}
                        className="text-sm font-semibold text-gray-900 hover:text-blue-700 hover:underline"
                      >
                        {client.name}
                      </Link>
                      <span className="text-sm text-gray-500">{formatPhone(client.phone)}</span>
                      <span className="text-xs text-gray-400">{client.storeName}</span>
                    </div>

                    {client.bikes.map((bike) => (
                      <div key={bike.id}>
                        <p className="text-xs text-gray-600">
                          <span className="font-medium text-gray-900">{bike.name}</span> ·{' '}
                          <span className="tabular-nums">{formatKm(bike.totalKm)} km</span>
                        </p>
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {bike.overdue.map((o) => (
                            <li
                              key={o.key}
                              className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium tabular-nums text-red-700"
                              title={`${formatKm(o.kmSince)} km rodados para um intervalo de ${formatKm(o.thresholdKm)} km`}
                            >
                              <span aria-hidden>{o.icon}</span>
                              {o.label} +{formatKm(o.kmSince - o.thresholdKm)} km
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}

                    {client.kmUpdatedAt && (
                      <p className="text-xs text-gray-400">Km do Strava lido em {formatDate(client.kmUpdatedAt)}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-start gap-1.5 lg:items-end">
                    {link ? (
                      // Abre o WhatsApp com a mensagem escrita (dá para editar antes de enviar)
                      // e registra o aviso para a loja não avisar duas vezes
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => markContacted.mutate(client.id)}
                        className={
                          !client.needsContact
                            ? 'inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50'
                            : 'inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700'
                        }
                      >
                        <MessageCircle className="h-4 w-4" />
                        {client.contactedAt ? 'Avisar de novo' : 'Avisar no WhatsApp'}
                      </a>
                    ) : (
                      <span className="text-xs text-gray-500">Telefone sem formato de WhatsApp</span>
                    )}
                    {client.contactedAt &&
                      (client.needsContact ? (
                        <span className="text-xs text-gray-500">Último aviso em {formatDate(client.contactedAt)}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-green-700">
                          <Check className="h-3.5 w-3.5" />
                          Avisado em {formatDate(client.contactedAt)}
                        </span>
                      ))}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
