'use client'

// Bloco "Pagamento" da OS: Pix ou cartão parcelado pelo Asaas.
// Usado no link público do cliente e no diálogo da OS da equipe.

import { useEffect, useRef, useState } from 'react'
import axios from 'axios'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, CheckCircle2, Copy, CreditCard, Link2, QrCode, RefreshCw, XCircle } from 'lucide-react'
import { Button, Input, Select } from '@/components/ui'
import { formatBRL } from '@/lib/billing/labels'
import {
  paymentErrorInfo,
  useCancelCharge,
  useOrderPayment,
  useStartCharge,
  useSyncCharge,
  type OrderPaymentSource,
  type PaymentBlockState,
} from '@/hooks/api/use-order-payment'

const REASON_TEXT: Record<string, string> = {
  GATEWAY_INATIVO: 'Pagamento online desligado para esta empresa',
  NAO_FINALIZADA: 'Pagamento online disponível quando a OS for finalizada',
  VIP: 'OS VIP: sem cobrança online',
  SEM_VALOR: 'OS sem valor a cobrar',
}

const ALERT_TEXT: Record<string, string> = {
  VALOR_DIFERENTE: 'Valor pago diferente do total da OS',
  DUPLICIDADE:
    'Pagamento em duplicidade: confira se a baixa manual não foi deste mesmo pagamento antes de estornar pelo painel do Asaas',
  ESTORNO: 'Pagamento estornado ou contestado',
}

const METHOD_TEXT: Record<string, string> = {
  PIX_ONLINE: 'Pix online',
  CARTAO_ONLINE: 'Cartão online',
  MANUAL: 'Manual',
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Copia com fallback para navegadores que bloqueiam a área de transferência
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    document.body.removeChild(ta)
    return ok
  }
}

const box = 'rounded-lg border border-gray-200 bg-white p-3 text-gray-900'

const cents = (n: number) => Math.round(n * 100)

export default function OrderPaymentBlock({ source }: { source: OrderPaymentSource }) {
  const isStaff = source.kind === 'staff'
  const orderId = source.kind === 'staff' ? source.orderId : ''
  const qc = useQueryClient()
  const { data } = useOrderPayment(source)
  const start = useStartCharge(source)
  const cancel = useCancelCharge(orderId)
  const sync = useSyncCharge(orderId)

  const [method, setMethod] = useState<'PIX' | 'CREDIT_CARD'>('PIX')
  const [installments, setInstallments] = useState('1')
  const [document_, setDocument] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [docError, setDocError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [copiedPix, setCopiedPix] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  // Com cobrança aberta, o formulário volta para trocar a forma de pagamento
  const [changing, setChanging] = useState(false)

  // Quando a cobrança vira paga, a equipe vê a OS atualizada na lista
  const wasPaid = useRef<boolean | null>(null)
  const paidNow = !!data?.paid
  useEffect(() => {
    if (!data) return
    if (wasPaid.current === false && paidNow && isStaff) qc.invalidateQueries({ queryKey: ['orders'] })
    wasPaid.current = paidNow
  }, [data, paidNow, isStaff, qc])

  if (!data) return null

  if (data.paid) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-900">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Pagamento confirmado
        </p>
        {isStaff && (
          <p className="mt-1 text-xs text-green-800">
            Pago em {formatDate(data.paid.paidAt)}
            {data.paid.method ? ` · ${METHOD_TEXT[data.paid.method] ?? data.paid.method}` : ''}
          </p>
        )}
        {isStaff && <Alerts alerts={data.alerts} />}
      </div>
    )
  }

  if (!data.available) {
    if (!isStaff) return null
    return (
      <div className="space-y-2">
        <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
          {data.reason ? (REASON_TEXT[data.reason] ?? 'Pagamento online indisponível') : 'Pagamento online indisponível'}
        </p>
        <Alerts alerts={data.alerts} />
      </div>
    )
  }

  const charge = data.charge
  const pending = charge?.status === 'PENDING'
  const pixExpired = !!charge?.pixExpiresAt && new Date(charge.pixExpiresAt).getTime() < Date.now()
  const showForm = !charge || (pending && changing)

  const submit = async (chosen: 'PIX' | 'CREDIT_CARD' = method) => {
    setFormError(null)
    setDocError(null)
    try {
      await start.mutateAsync({
        method: chosen,
        installments: chosen === 'CREDIT_CARD' ? Number(installments) : undefined,
        document: data.needsDocument ? document_ : undefined,
      })
      setChanging(false)
    } catch (e) {
      const { message, code } = paymentErrorInfo(e)
      if (code === 'DOCUMENTO_INVALIDO') setDocError(message)
      else setFormError(message)
    }
  }

  const copyPix = async () => {
    if (!charge?.pixPayload) return
    if (await copyText(charge.pixPayload)) {
      setCopiedPix(true)
      setTimeout(() => setCopiedPix(false), 2000)
    }
  }

  const copyPaymentLink = async () => {
    setLinkError(null)
    try {
      const { data: share } = await axios.post<{ path?: unknown }>(`/api/orders/${orderId}/share`, {})
      if (typeof share?.path !== 'string' || !share.path.startsWith('/os/')) throw new Error('resposta inesperada')
      if (!(await copyText(`${window.location.origin}${share.path}`))) throw new Error('cópia bloqueada')
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      setLinkError('Não foi possível copiar o link. Tente de novo.')
    }
  }

  const run = async (fn: () => Promise<PaymentBlockState>) => {
    setActionError(null)
    try {
      await fn()
    } catch (e) {
      setActionError(paymentErrorInfo(e).message)
    }
  }

  const doCancel = () => {
    if (window.confirm('Cancelar a cobrança? O cliente não poderá mais pagar por ela.')) run(() => cancel.mutateAsync())
  }

  // Valores já com as taxas do Asaas, se a OS repassa (calculados no servidor): o cliente vê antes de escolher
  const installmentOptions = data.options.card.map((o) => ({
    value: String(o.installments),
    label: `${o.installments}x de ${formatBRL(o.installmentValue)} (total ${formatBRL(o.total)})`,
  }))
  const chosenCard = data.options.card.find((o) => String(o.installments) === installments)
  const chosenTotal = method === 'PIX' ? data.options.pix : chosenCard?.total ?? data.total

  return (
    <div className="space-y-3">
      <section className={box}>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
          <CreditCard className="h-4 w-4 text-gray-600" />
          Pagamento online
          <span className="ml-auto text-sm font-medium text-gray-700">{formatBRL(data.total)}</span>
        </h3>

        {showForm && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pagamento">
              {(['PIX', 'CREDIT_CARD'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => setMethod(m)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${
                    method === m
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {m === 'PIX' ? <QrCode className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}
                  {m === 'PIX' ? 'Pix' : 'Cartão'}
                </button>
              ))}
            </div>

            {method === 'CREDIT_CARD' && (
              <Select
                label="Parcelas"
                value={installments}
                onChange={(e) => setInstallments(e.target.value)}
                options={installmentOptions}
              />
            )}

            {cents(chosenTotal) !== cents(data.total) && (
              <p className="text-sm text-gray-800">
                Total {method === 'PIX' ? 'no Pix' : 'no cartão'}: <strong>{formatBRL(chosenTotal)}</strong>
                {method === 'CREDIT_CARD' && <span className="text-gray-600"> (com taxas do cartão)</span>}
              </p>
            )}

            {data.needsDocument && (
              <Input
                label="CPF ou CNPJ do pagador"
                mask="cpfCnpj"
                inputMode="numeric"
                value={document_}
                onChange={(e) => {
                  setDocument(e.target.value)
                  setDocError(null)
                }}
                error={docError ?? undefined}
              />
            )}

            <Button onClick={() => submit()} isLoading={start.isPending} className="w-full">
              {method === 'PIX' ? 'Gerar Pix' : 'Continuar para o cartão'}
            </Button>
            {formError && <p className="text-xs text-red-600">{formError}</p>}
            {changing && (
              <button
                type="button"
                onClick={() => {
                  setChanging(false)
                  setFormError(null)
                }}
                className="w-full text-center text-xs font-medium text-gray-600 underline hover:text-gray-900"
              >
                Voltar para a cobrança atual
              </button>
            )}
          </div>
        )}

        {charge?.method === 'PIX' && pending && !changing && pixExpired && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Pix expirado
            </p>
            <Button onClick={() => submit('PIX')} isLoading={start.isPending} className="w-full">
              Gerar novo Pix
            </Button>
            {formError && <p className="text-xs text-red-600">{formError}</p>}
          </div>
        )}

        {charge?.method === 'PIX' && pending && !changing && !pixExpired && (
          <div className="space-y-3">
            {charge.pixImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`data:image/png;base64,${charge.pixImage}`}
                alt="QR Code do Pix"
                className="mx-auto h-48 w-48 rounded-md border border-gray-200 bg-white p-1"
              />
            )}
            {charge.pixPayload && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-gray-700">Pix copia e cola</p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={charge.pixPayload}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900"
                  />
                  <button
                    type="button"
                    onClick={copyPix}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    {copiedPix ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                    {copiedPix ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>
            )}
            {charge.pixExpiresAt && (
              <p className="text-xs text-gray-600">Válido até {formatDateTime(charge.pixExpiresAt)}</p>
            )}
            <p className="text-xs text-gray-600">Aguardando o pagamento. Esta tela atualiza sozinha quando o Pix for confirmado.</p>
          </div>
        )}

        {charge?.method === 'CREDIT_CARD' && pending && !changing && (
          <div className="space-y-3">
            <p className="text-sm text-gray-800">
              {charge.installmentCount}x de {formatBRL(charge.installmentValue)} no cartão
            </p>
            {charge.invoiceUrl ? (
              <a
                href={charge.invoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <CreditCard className="h-4 w-4" />
                Pagar com cartão
              </a>
            ) : (
              <p className="text-xs text-gray-600">Link de pagamento indisponível. Tente novamente em instantes.</p>
            )}
            <p className="text-xs text-gray-600">Aguardando o pagamento. Esta tela atualiza sozinha quando for confirmado.</p>
          </div>
        )}

        {pending && !changing && (
          <button
            type="button"
            onClick={() => {
              setMethod(charge.method)
              if (charge.method === 'CREDIT_CARD') setInstallments(String(charge.installmentCount))
              setFormError(null)
              setChanging(true)
            }}
            className="mt-3 w-full text-center text-xs font-medium text-blue-700 underline hover:text-blue-900"
          >
            Trocar forma de pagamento
          </button>
        )}

        {charge && !pending && (
          <p className="text-xs text-gray-600">Cobrança encerrada sem pagamento.</p>
        )}
      </section>

      {isStaff && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={copyPaymentLink}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {copiedLink ? <Check className="h-4 w-4 text-green-600" /> : <Link2 className="h-4 w-4" />}
              {copiedLink ? 'Link copiado' : 'Copiar link de pagamento'}
            </button>
            <button
              type="button"
              onClick={() => run(() => sync.mutateAsync())}
              disabled={sync.isPending}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${sync.isPending ? 'animate-spin' : ''}`} />
              Sincronizar com o Asaas
            </button>
            {pending && (
              <button
                type="button"
                onClick={doCancel}
                disabled={cancel.isPending}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                Cancelar cobrança
              </button>
            )}
          </div>
          {(linkError || actionError) && <p className="text-xs text-red-600">{linkError ?? actionError}</p>}
          <Alerts alerts={data.alerts} />
        </div>
      )}
    </div>
  )
}

function Alerts({ alerts }: { alerts: string[] }) {
  if (!alerts?.length) return null
  return (
    <ul className="space-y-1">
      {alerts.map((a) => (
        <li
          key={a}
          className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {ALERT_TEXT[a] ?? a}
        </li>
      ))}
    </ul>
  )
}
