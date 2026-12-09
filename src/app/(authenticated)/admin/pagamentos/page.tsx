'use client'

import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import axios from 'axios'
import { Building2, CreditCard } from 'lucide-react'
import { Button, Input, Select } from '@/components/ui'
import { Card, CardContent } from '@/components/ui/Card'
import {
  useCompanies,
  usePaymentGateway,
  useSaveGatewayKey,
  useRemoveGatewayKey,
  useGatewayWebhookAction,
} from '@/hooks/api'
import { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS } from '@/lib/payments/labels'

function errorText(e: unknown): string {
  if (axios.isAxiosError(e) && e.response?.data?.error) return String(e.response.data.error)
  return 'Não foi possível concluir a operação'
}

function formatChecked(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('pt-BR') : null
}

function GatewayPanel({ companyId }: { companyId?: string }) {
  const { data: gateway, isLoading } = usePaymentGateway(companyId)
  const save = useSaveGatewayKey(companyId)
  const remove = useRemoveGatewayKey(companyId)
  const webhook = useGatewayWebhookAction(companyId)
  const [apiKey, setApiKey] = useState('')
  const [maxInstallments, setMaxInstallments] = useState('1')
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  // Ao abrir (e ao trocar de empresa), confere o webhook uma vez
  const checkedFor = useRef<string | null>(null)
  const { mutate: checkWebhook } = webhook
  const connected = gateway?.status === 'ATIVO'
  useEffect(() => {
    const k = companyId ?? 'own'
    if (connected && checkedFor.current !== k) {
      checkedFor.current = k
      checkWebhook('check')
    }
  }, [connected, companyId, checkWebhook])

  useEffect(() => {
    if (gateway) setMaxInstallments(String(gateway.maxInstallments))
  }, [gateway?.maxInstallments]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading || !gateway) {
    return <div className="py-8 text-center text-sm text-gray-500">Carregando...</div>
  }

  if (!gateway.enabled) {
    return (
      <Card>
        <CardContent className="py-6">
          <p className="text-sm text-gray-700">
            O pagamento pelo gateway ainda não foi liberado para a sua empresa. Fale com o suporte.
          </p>
        </CardContent>
      </Card>
    )
  }

  const broken = gateway.webhookState === 'PAUSADO' || gateway.webhookState === 'REMOVIDO'
  const checkedAt = formatChecked(gateway.webhookCheckedAt)

  const handleSave = async () => {
    setMessage(null)
    try {
      await save.mutateAsync({ apiKey: apiKey.trim() || undefined, maxInstallments: Number(maxInstallments) })
      setApiKey('')
      setMessage({ type: 'ok', text: 'Configurações salvas' })
    } catch (e) {
      setMessage({ type: 'error', text: errorText(e) })
    }
  }

  const handleRemove = async () => {
    if (!window.confirm('Remover a chave do Asaas? Os pagamentos pelo gateway serão interrompidos.')) return
    setMessage(null)
    try {
      await remove.mutateAsync()
      setMessage({ type: 'ok', text: 'Chave removida' })
    } catch (e) {
      setMessage({ type: 'error', text: errorText(e) })
    }
  }

  return (
    <Card>
      <CardContent className="space-y-5 py-6">
        <div>
          <p className="text-sm text-gray-500">Situação</p>
          <p className="font-medium text-gray-900">{GATEWAY_STATUS_LABELS[gateway.status]}</p>
        </div>

        {connected && gateway.webhookState && (
          <div className="space-y-2">
            <p className="text-sm text-gray-700">
              {WEBHOOK_STATE_LABELS[gateway.webhookState]}
              {checkedAt && <span className="text-gray-500"> (checado em {checkedAt})</span>}
            </p>
            {broken && (
              <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
                <p>Os pagamentos não estão chegando sozinhos. Reative o webhook; enquanto isso, use Sincronizar na OS.</p>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={webhook.isPending}
                  onClick={() => webhook.mutate('reactivate')}
                >
                  Reativar
                </Button>
              </div>
            )}
            {webhook.isError && <p className="text-sm text-red-700">{errorText(webhook.error)}</p>}
          </div>
        )}

        <div className="space-y-1">
          <Input
            label="Chave de API do Asaas"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={gateway.apiKeyLast4 ? 'Cole uma nova chave para trocar' : 'Cole a chave de API'}
          />
          {gateway.apiKeyLast4 && (
            <p className="text-xs text-gray-500">Chave salva terminando em ••••{gateway.apiKeyLast4}</p>
          )}
        </div>

        <div className="sm:w-64">
          <Input
            label="Máximo de parcelas no cartão"
            type="number"
            min={1}
            max={12}
            value={maxInstallments}
            onChange={(e) => setMaxInstallments(e.target.value)}
          />
        </div>

        {message && (
          <p className={`text-sm ${message.type === 'ok' ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={handleSave} disabled={save.isPending} className="justify-center">
            {save.isPending ? 'Salvando...' : 'Salvar'}
          </Button>
          {gateway.apiKeyLast4 && (
            <Button variant="outline" onClick={handleRemove} disabled={remove.isPending} className="justify-center">
              Remover chave
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export default function PagamentosPage() {
  const { data: session } = useSession()
  const isSuperAdmin = session?.user?.role === 'SUPER_ADMIN'
  const [selectedCompanyId, setSelectedCompanyId] = useState('')

  const { data: companiesData } = useCompanies({ limit: 100 })
  const companies = companiesData?.data ?? []
  const firstCompanyId = companiesData?.data?.[0]?.id

  useEffect(() => {
    if (isSuperAdmin && firstCompanyId && !selectedCompanyId) setSelectedCompanyId(firstCompanyId)
  }, [isSuperAdmin, firstCompanyId, selectedCompanyId])

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-gray-900 sm:text-2xl">
          <CreditCard className="h-6 w-6" /> Pagamentos
        </h1>
        <p className="text-sm text-gray-500 sm:text-base">Conecte o Asaas para receber o pagamento das ordens de serviço</p>
      </div>

      {isSuperAdmin && (
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-4">
              <Building2 className="h-5 w-5 text-gray-400" />
              <div className="flex-1">
                <Select
                  label="Selecione a Empresa"
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  placeholder="Selecione uma empresa..."
                  options={companies.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isSuperAdmin ? (
        selectedCompanyId ? (
          <GatewayPanel key={selectedCompanyId} companyId={selectedCompanyId} />
        ) : (
          <p className="text-sm text-gray-500">Escolha uma empresa para configurar o pagamento</p>
        )
      ) : (
        <GatewayPanel />
      )}
    </div>
  )
}
