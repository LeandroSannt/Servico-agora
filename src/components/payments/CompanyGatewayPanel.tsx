'use client'

import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { Button, Input } from '@/components/ui'
import {
  usePaymentGateway,
  useSaveGatewayKey,
  useRemoveGatewayKey,
  useGatewayWebhookAction,
  useToggleCompanyGateway,
  useRefreshGatewayFees,
} from '@/hooks/api'
import { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS, chargeTotal, type ChargePricing } from '@/lib/payments/labels'
import { formatBRL } from '@/lib/billing/labels'

// Taxas do Asaas mostradas para consulta (lidas da conta da matriz)
const FEE_ROWS: { key: keyof ChargePricing; label: string; unit: '%' | 'R$' }[] = [
  { key: 'pixFee', label: 'Pix', unit: 'R$' },
  { key: 'cardFeePercent1x', label: 'Cartão à vista', unit: '%' },
  { key: 'cardFeePercent2to6', label: 'Cartão 2x a 6x', unit: '%' },
  { key: 'cardFeePercent7to12', label: 'Cartão 7x a 12x', unit: '%' },
  { key: 'cardFeeFixed', label: 'Cartão (por cobrança)', unit: 'R$' },
]

const feeText = (v: number, unit: '%' | 'R$') =>
  unit === 'R$' ? formatBRL(v) : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`

function errorText(e: unknown): string {
  if (axios.isAxiosError(e) && e.response?.data?.error) return String(e.response.data.error)
  return 'Não foi possível concluir a operação'
}

function formatChecked(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('pt-BR') : null
}

// Pagamento da OS de uma matriz (super admin, janela de configurações da matriz):
// liberar/desligar, chave do Asaas da empresa, máximo de parcelas e webhook
export default function CompanyGatewayPanel({ companyId }: { companyId: string }) {
  const { data: gateway, isLoading } = usePaymentGateway(companyId)
  const save = useSaveGatewayKey(companyId)
  const remove = useRemoveGatewayKey(companyId)
  const webhook = useGatewayWebhookAction(companyId)
  const toggle = useToggleCompanyGateway()
  const refreshFees = useRefreshGatewayFees(companyId)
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

  const maxN = Math.min(12, Math.max(1, Number(maxInstallments) || 1))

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
    <>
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

              {gateway.apiKeyLast4 && (
                <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-gray-900">Taxas do Asaas desta conta</p>
                      <p className="text-xs text-gray-500">
                        Lidas do contrato no Asaas. Ao finalizar a OS, quem finaliza escolhe se repassa ao cliente.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={refreshFees.isPending}
                      onClick={() => refreshFees.mutate()}
                    >
                      {refreshFees.isPending ? 'Atualizando...' : 'Atualizar'}
                    </Button>
                  </div>
                  {gateway.feesCheckedAt ? (
                    <>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                        {FEE_ROWS.map((r) => (
                          <div key={r.key}>
                            <dt className="text-xs text-gray-500">{r.label}</dt>
                            <dd className="text-gray-900">{feeText(gateway.pricing[r.key], r.unit)}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="text-xs text-gray-600">
                        Com repasse, OS de R$ 100,00 fica: Pix {formatBRL(chargeTotal(100, 'PIX', 1, gateway.pricing))} · cartão 1x{' '}
                        {formatBRL(chargeTotal(100, 'CREDIT_CARD', 1, gateway.pricing))}
                        {maxN > 1 && <> · {maxN}x {formatBRL(chargeTotal(100, 'CREDIT_CARD', maxN, gateway.pricing))}</>}
                      </p>
                      <p className="text-xs text-gray-500">Atualizadas em {formatChecked(gateway.feesCheckedAt)}.</p>
                    </>
                  ) : (
                    <p className="text-xs text-amber-700">Taxas ainda não lidas. Clique em Atualizar.</p>
                  )}
                  {refreshFees.isError && <p className="text-xs text-red-700">{errorText(refreshFees.error)}</p>}
                </div>
              )}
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
            {gateway.enabled && (
              <Button onClick={handleSave} disabled={save.isPending} className="justify-center">
                {save.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
