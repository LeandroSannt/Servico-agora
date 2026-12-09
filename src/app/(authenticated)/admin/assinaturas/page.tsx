'use client'

import { useRef, useState } from 'react'
import { Search, CreditCard, ExternalLink, Copy, Check } from 'lucide-react'
import { Button, Input, Select, EmptyState, Modal, Pagination } from '@/components/ui'
import { Card, CardContent } from '@/components/ui/Card'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/Table'
import {
  useSubscriptions,
  useSubscriptionDetail,
  useCreateSubscription,
  useSubscriptionAction,
  useCancelSubscription,
  type SubscriptionSummary,
  type SubscriptionInvoice,
} from '@/hooks/api'
import { formatCNPJ } from '@/lib/utils'
import { formatBillingDate } from '@/lib/billing/banner'
import { todayInSaoPaulo } from '@/lib/billing/dates'
import {
  SITUATION_LABELS,
  apiErrorMessage,
  billingTypeLabel,
  CYCLE_LABELS,
  formatValueWithCycle,
  blockReasonLabel,
  formatBRL,
  invoiceBadgeClass,
  invoiceStatusLabel,
  invoiceToShare,
  parseMoneyInput,
  situationBadgeClass,
  situationLabel,
} from '@/lib/billing/labels'
import { createSubscriptionSchema, subscriptionActionSchema } from '@/lib/validations/subscription'

const PAGE_SIZE = 10

const STATUS_OPTIONS = [
  { value: '', label: 'Todas as situações' },
  ...Object.entries(SITUATION_LABELS).map(([value, label]) => ({ value, label })),
]

const CYCLE_OPTIONS = Object.entries(CYCLE_LABELS).map(([value, label]) => ({ value, label }))

type Cycle = 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUALLY' | 'YEARLY'

/** Valor com o ciclo ("R$ 269,90 / trimestral"); sem valor, "-". */
function valueText(s: { monthlyValue: number | null; cycle: string | null }) {
  return s.monthlyValue !== null ? formatValueWithCycle(s.monthlyValue, s.cycle ?? 'MONTHLY') : '-'
}

const BILLING_TYPE_OPTIONS = [
  { value: 'UNDEFINED', label: billingTypeLabel('UNDEFINED') },
  { value: 'CREDIT_CARD', label: billingTypeLabel('CREDIT_CARD') },
]

function SituationBadge({ situation }: { situation: string }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${situationBadgeClass(situation)}`}
    >
      {situationLabel(situation)}
    </span>
  )
}

function fmtDate(date: string | null) {
  return date ? formatBillingDate(date) : '-'
}

// ---------------------------------------------------------------------------
// Detalhe da empresa (modal)
// ---------------------------------------------------------------------------

// Link da fatura em aberto, para o admin mandar à empresa (ex.: cliente ao lado, sem acesso ao e-mail)
function PaymentLinkBox({ invoices }: { invoices: SubscriptionInvoice[] }) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const invoice = invoiceToShare(invoices)

  if (!invoice?.invoiceUrl) {
    return (
      <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
        Nenhuma fatura em aberto no momento. Se acabou de criar a assinatura e o link não apareceu, use
        &quot;Sincronizar com o Asaas&quot;.
      </p>
    )
  }

  const url = invoice.invoiceUrl
  const copy = async () => {
    setCopyError(false)
    let ok = false
    try {
      await navigator.clipboard.writeText(url)
      ok = true
    } catch {
      // Navegadores que bloqueiam a área de transferência: copia selecionando o campo
      const input = inputRef.current
      if (input) {
        input.focus()
        input.select()
        ok = document.execCommand('copy')
      }
    }
    if (!ok) {
      setCopyError(true)
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
      <p className="text-sm font-medium text-blue-900">Link de pagamento da fatura</p>
      <p className="text-xs text-blue-900">
        {invoiceStatusLabel(invoice.status)} · vence em {fmtDate(invoice.dueDate)} · {formatBRL(invoice.value)}
      </p>
      <input
        ref={inputRef}
        readOnly
        aria-label="Link de pagamento"
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-md border border-blue-200 bg-white px-2 py-1.5 text-xs text-gray-900"
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copiado' : 'Copiar link'}
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          <ExternalLink className="h-4 w-4" /> Abrir
        </a>
      </div>
      {copyError && (
        <p className="text-xs text-red-700">Não foi possível copiar. Selecione o link acima e copie manualmente.</p>
      )}
    </section>
  )
}

function SubscriptionDetailModal({ companyId, onClose }: { companyId: string; onClose: () => void }) {
  const { data: detail, isLoading, isError } = useSubscriptionDetail(companyId)
  const createMutation = useCreateSubscription()
  const actionMutation = useSubscriptionAction()
  const cancelMutation = useCancelSubscription()

  const [error, setError] = useState<string | null>(null)
  const [monthlyValue, setMonthlyValue] = useState('')
  const [dueDay, setDueDay] = useState('10')
  const [billingType, setBillingType] = useState<'UNDEFINED' | 'CREDIT_CARD'>('UNDEFINED')
  const [cycle, setCycle] = useState<Cycle>('MONTHLY')
  const [newValue, setNewValue] = useState('')
  const [grantUntil, setGrantUntil] = useState('')

  // Qualquer requisição em andamento trava todos os botões (evita clique duplo)
  const busy = createMutation.isPending || actionMutation.isPending || cancelMutation.isPending
  const runningAction = actionMutation.isPending ? actionMutation.variables?.data.action : undefined

  const hasSubscription = !!detail?.hasActiveSubscription

  const run = async (fn: () => Promise<unknown>, onDone?: () => void) => {
    setError(null)
    try {
      await fn()
      onDone?.()
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }

  const handleCreate = () => {
    const parsed = createSubscriptionSchema.safeParse({
      monthlyValue: parseMoneyInput(monthlyValue),
      dueDay: dueDay.trim() === '' ? NaN : Number(dueDay),
      billingType,
      cycle,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos')
      return
    }
    run(
      () => createMutation.mutateAsync({ companyId, data: parsed.data }),
      () => setMonthlyValue('')
    )
  }

  const sendAction = (payload: unknown, onDone?: () => void) => {
    const parsed = subscriptionActionSchema.safeParse(payload)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Dados inválidos')
      return
    }
    run(() => actionMutation.mutateAsync({ companyId, data: parsed.data }), onDone)
  }

  const handleChangeValue = () =>
    sendAction({ action: 'changeValue', monthlyValue: parseMoneyInput(newValue) }, () => setNewValue(''))

  const handleBlock = () => {
    if (!window.confirm('Bloquear o acesso desta empresa agora?')) return
    sendAction({ action: 'block' })
  }

  const handleRevoke = () => {
    if (!window.confirm('Remover a liberação de acesso desta empresa?')) return
    sendAction({ action: 'revokeGrant' })
  }

  const handleGrant = () => sendAction({ action: 'grant', until: grantUntil }, () => setGrantUntil(''))

  const handleCancel = () => {
    if (!window.confirm('Cancelar a assinatura desta empresa? As cobranças futuras serão encerradas no Asaas.')) return
    run(() => cancelMutation.mutateAsync(companyId))
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={detail?.name ?? 'Assinatura'}
      description={detail ? `CNPJ ${formatCNPJ(detail.cnpj)}` : undefined}
      size="full"
    >
      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : isError || !detail ? (
        <p className="text-sm text-red-700">Não foi possível carregar a assinatura desta empresa.</p>
      ) : (
        <div className="space-y-5">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          )}

          {/* Situação */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-gray-500">Situação</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <SituationBadge situation={detail.situation} />
                {detail.blocked && blockReasonLabel(detail.blockReason) && (
                  <span className="text-xs text-gray-700">{blockReasonLabel(detail.blockReason)}</span>
                )}
              </div>
            </div>
            <div>
              <p className="text-gray-500">Valor</p>
              <p className="mt-1 font-medium text-gray-900">
                {valueText(detail)}
              </p>
            </div>
            <div>
              <p className="text-gray-500">Próximo vencimento</p>
              <p className="mt-1 font-medium text-gray-900">{fmtDate(detail.nextDueDate)}</p>
            </div>
            <div>
              <p className="text-gray-500">Dias de atraso</p>
              <p className="mt-1 font-medium text-gray-900">{detail.overdueDays}</p>
            </div>
            {detail.blockDate && (
              <div className="col-span-2">
                <p className="text-gray-500">Data do bloqueio</p>
                <p className="mt-1 font-medium text-gray-900">{fmtDate(detail.blockDate)}</p>
              </div>
            )}
          </div>

          {hasSubscription && <PaymentLinkBox invoices={detail.invoices} />}

          {/* Assinatura */}
          {hasSubscription ? (
            <section className="space-y-3 border-t border-gray-100 pt-4">
              <h3 className="text-sm font-semibold text-gray-900">Assinatura</h3>
              <div className="flex items-end gap-2">
                <Input
                  label="Alterar valor (R$)"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  disabled={busy}
                />
                <Button
                  onClick={handleChangeValue}
                  disabled={busy || newValue.trim() === ''}
                  isLoading={runningAction === 'changeValue'}
                  className="shrink-0"
                >
                  Alterar valor
                </Button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  variant="outline"
                  onClick={() => sendAction({ action: 'sync' })}
                  disabled={busy}
                  isLoading={runningAction === 'sync'}
                >
                  Sincronizar com o Asaas
                </Button>
                <Button
                  variant="danger"
                  onClick={handleCancel}
                  disabled={busy}
                  isLoading={cancelMutation.isPending}
                >
                  Cancelar assinatura
                </Button>
              </div>
            </section>
          ) : (
            <section className="space-y-3 border-t border-gray-100 pt-4">
              <h3 className="text-sm font-semibold text-gray-900">Criar assinatura</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Ciclo"
                  options={CYCLE_OPTIONS}
                  value={cycle}
                  onChange={(e) => setCycle(e.target.value as Cycle)}
                  disabled={busy}
                />
                <Input
                  label="Valor de cada cobrança (R$)"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={monthlyValue}
                  onChange={(e) => setMonthlyValue(e.target.value)}
                  disabled={busy}
                />
                <Input
                  label="Dia de vencimento (1 a 28)"
                  type="number"
                  min={1}
                  max={28}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  disabled={busy}
                />
                <Select
                  label="Forma de cobrança"
                  options={BILLING_TYPE_OPTIONS}
                  value={billingType}
                  onChange={(e) => setBillingType(e.target.value as 'UNDEFINED' | 'CREDIT_CARD')}
                  disabled={busy}
                />
              </div>
              <Button onClick={handleCreate} disabled={busy} isLoading={createMutation.isPending}>
                Criar assinatura
              </Button>
            </section>
          )}

          {/* Acesso */}
          <section className="space-y-3 border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900">Acesso</h3>
            <div>
              {detail.blocked && detail.blockReason === 'MANUAL' ? (
                <Button
                  variant="success"
                  onClick={() => sendAction({ action: 'unblock' })}
                  disabled={busy}
                  isLoading={runningAction === 'unblock'}
                >
                  Desbloquear
                </Button>
              ) : (
                <Button
                  variant="danger"
                  onClick={handleBlock}
                  disabled={busy}
                  isLoading={runningAction === 'block'}
                >
                  Bloquear agora
                </Button>
              )}
            </div>
            {detail.accessGrantedUntil && (
              <p className="text-sm text-gray-900">Liberado até {formatBillingDate(detail.accessGrantedUntil)}</p>
            )}
            <div className="flex items-end gap-2">
              <Input
                label="Liberar acesso até"
                type="date"
                min={todayInSaoPaulo(new Date())}
                value={grantUntil}
                onChange={(e) => setGrantUntil(e.target.value)}
                disabled={busy}
              />
              <Button
                onClick={handleGrant}
                disabled={busy || !grantUntil}
                isLoading={runningAction === 'grant'}
                className="shrink-0"
              >
                Liberar
              </Button>
              {detail.accessGrantedUntil && (
                <Button
                  variant="outline"
                  onClick={handleRevoke}
                  disabled={busy}
                  isLoading={runningAction === 'revokeGrant'}
                  className="shrink-0"
                >
                  Remover liberação
                </Button>
              )}
            </div>
          </section>

          {/* Faturas */}
          <section className="space-y-2 border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold text-gray-900">Histórico de faturas</h3>
            {detail.invoices.length === 0 ? (
              <p className="text-sm text-gray-600">Nenhuma fatura.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500">
                      <th className="py-2 pr-3 font-medium">Vencimento</th>
                      <th className="py-2 pr-3 font-medium">Valor</th>
                      <th className="py-2 pr-3 font-medium">Situação</th>
                      <th className="py-2 pr-3 font-medium">Pago em</th>
                      <th className="py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.invoices.map((inv) => (
                      <tr key={inv.id} className="border-t border-gray-100 text-gray-900">
                        <td className="py-2 pr-3">{formatBillingDate(inv.dueDate)}</td>
                        <td className="py-2 pr-3">{formatBRL(inv.value)}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${invoiceBadgeClass(inv.status)}`}
                          >
                            {invoiceStatusLabel(inv.status)}
                          </span>
                        </td>
                        <td className="py-2 pr-3">{inv.paidAt ? formatBillingDate(inv.paidAt.slice(0, 10)) : '-'}</td>
                        <td className="py-2 text-right">
                          {inv.invoiceUrl && (
                            <a
                              href={inv.invoiceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                            >
                              Abrir fatura
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

export default function SubscriptionsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { data, isLoading, isError, refetch } = useSubscriptions({ search, status, page, limit: PAGE_SIZE })
  const rows = data?.data ?? []
  const pagination = data?.pagination

  const overdueText = (s: SubscriptionSummary) => (s.overdueDays > 0 ? `${s.overdueDays} dia(s)` : '-')

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Assinaturas</h1>
        <p className="text-sm sm:text-base text-gray-500">Acompanhe e gerencie a cobrança das assinaturas das empresas</p>
      </div>

      <Card>
        <CardContent className="py-3 sm:py-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Buscar por nome ou CNPJ..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                className="pl-10"
              />
            </div>
            <div className="sm:w-56">
              <Select
                aria-label="Filtrar por situação"
                options={STATUS_OPTIONS}
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : isError ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <p className="text-sm font-medium text-red-700">Não foi possível carregar as assinaturas.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={<CreditCard className="w-8 h-8" />}
              title="Nenhuma empresa encontrada"
              description="Ajuste a busca ou o filtro de situação"
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile */}
          <div className="lg:hidden space-y-3">
            {rows.map((s) => (
              <button
                key={s.companyId}
                type="button"
                onClick={() => setSelectedId(s.companyId)}
                className="w-full text-left bg-white rounded-lg shadow-sm border p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-gray-900 truncate">{s.name}</p>
                  <SituationBadge situation={s.situation} />
                </div>
                <p className="text-xs font-mono text-gray-600">{formatCNPJ(s.cnpj)}</p>
                <div className="grid grid-cols-2 gap-2 text-sm text-gray-700">
                  <span>{valueText(s)}</span>
                  <span>Venc.: {fmtDate(s.nextDueDate)}</span>
                  <span>Atraso: {overdueText(s)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Desktop */}
          <Card className="hidden lg:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>CNPJ</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Próximo vencimento</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Dias de atraso</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((s) => (
                    <TableRow key={s.companyId} className="cursor-pointer" onClick={() => setSelectedId(s.companyId)}>
                      <TableCell>
                        <span className="font-medium text-gray-900">{s.name}</span>
                      </TableCell>
                      <TableCell className="font-mono text-sm text-gray-700">{formatCNPJ(s.cnpj)}</TableCell>
                      <TableCell className="text-gray-900">
                        {valueText(s)}
                      </TableCell>
                      <TableCell className="text-gray-900">{fmtDate(s.nextDueDate)}</TableCell>
                      <TableCell>
                        <SituationBadge situation={s.situation} />
                      </TableCell>
                      <TableCell className="text-gray-900">{overdueText(s)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {pagination && (
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              onPageChange={setPage}
              itemLabel="empresas"
            />
          )}
        </>
      )}

      {selectedId && <SubscriptionDetailModal key={selectedId} companyId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  )
}
