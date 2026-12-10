'use client'

import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { Button, Input, Modal } from '@/components/ui'
import {
  usePaymentGateway,
  useSaveGatewayKey,
  useRemoveGatewayKey,
  useGatewayWebhookAction,
  useToggleCompanyGateway,
} from '@/hooks/api'
import { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS } from '@/lib/payments/labels'

function errorText(e: unknown): string {
  if (axios.isAxiosError(e) && e.response?.data?.error) return String(e.response.data.error)
  return 'Não foi possível concluir a operação'
}

function formatChecked(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('pt-BR') : null
}

// Pagamento da OS de uma empresa (super admin, na tela Empresas):
// liberar/desligar, chave do Asaas da empresa, máximo de parcelas e webhook
export default function CompanyGatewayModal({
  companyId,
  companyName,
  onClose,
}: {
  companyId: string
  companyName: string
  onClose: () => void
}) {
  const { data: gateway, isLoading } = usePaymentGateway(companyId)
  const save = useSaveGatewayKey(companyId)
  const remove = useRemoveGatewayKey(companyId)
  const webhook = useGatewayWebhookAction(companyId)
  const toggle = useToggleCompanyGateway()
  const [apiKey, setApiKey] = useState('')
  const [maxInstallments, setMaxInstallments] = useState('1')
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  // Ao abrir, confere o webhook uma vez
  const checked = useRef(false)
  const { mutate: checkWebhook } = webhook
  const connected = gateway?.status === 'ATIVO'
  useEffect(() => {
    if (connected && !checked.current) {
      checked.current = true
      checkWebhook('check')
    }
  }, [connected, checkWebhook])

  useEffect(() => {
    if (gateway) setMaxInstallments(String(gateway.maxInstallments))
  }, [gateway?.maxInstallments]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggle = async () => {
    if (!gateway) return
    setMessage(null)
    try {
      await toggle.mutateAsync({ companyId, enabled: !gateway.enabled })
    } catch (e) {
      setMessage({ type: 'error', text: errorText(e) })
    }
  }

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

  const broken = gateway?.webhookState === 'PAUSADO' || gateway?.webhookState === 'REMOVIDO'
  const checkedAt = formatChecked(gateway?.webhookCheckedAt ?? null)

  return (
    <Modal isOpen onClose={onClose} title="Pagamento da OS" description={companyName} size="md">
      {isLoading || !gateway ? (
        <div className="py-8 text-center text-sm text-gray-500">Carregando...</div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-gray-900">Pagamento pelo gateway</p>
              <p className="text-sm text-gray-500">{GATEWAY_STATUS_LABELS[gateway.status]}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={gateway.enabled}
              aria-label={gateway.enabled ? 'Desligar o pagamento pelo gateway' : 'Liberar o pagamento pelo gateway'}
              disabled={toggle.isPending}
              onClick={handleToggle}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${gateway.enabled ? 'bg-blue-600' : 'bg-gray-300'}`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${gateway.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {!gateway.enabled ? (
            <p className="text-sm text-gray-600">Ligue o pagamento pelo gateway para colar a chave do Asaas da empresa.</p>
          ) : (
            <>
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
                {gateway.apiKeyLast4 ? (
                  <p className="text-xs text-gray-500">Chave salva terminando em ••••{gateway.apiKeyLast4}</p>
                ) : (
                  <p className="text-xs text-gray-500">No Asaas da empresa: Integrações › Chaves de API. O webhook é registrado sozinho.</p>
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
            </>
          )}

          {message && (
            <p className={`text-sm ${message.type === 'ok' ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
            {gateway.enabled && gateway.apiKeyLast4 && (
              <Button variant="outline" onClick={handleRemove} disabled={remove.isPending} className="justify-center">
                Remover chave
              </Button>
            )}
            <Button variant="outline" onClick={onClose} className="justify-center">
              Fechar
            </Button>
            {gateway.enabled && (
              <Button onClick={handleSave} disabled={save.isPending} className="justify-center">
                {save.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
