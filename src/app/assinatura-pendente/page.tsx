'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { signOut } from 'next-auth/react'
import { useBillingStatus } from '@/hooks/api/use-subscriptions'
import { formatBillingDate, suspendedMessage } from '@/lib/billing/banner'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export default function AssinaturaPendentePage() {
  const router = useRouter()
  const { data: status, isLoading, isError } = useBillingStatus()

  useEffect(() => {
    if (status && !status.blocked) router.replace('/')
  }, [status, router])

  if (isError || (!isLoading && !status)) {
    return (
      <Card>
        <p className="mt-4 text-sm text-gray-600">
          Não foi possível carregar a situação da assinatura. Tente novamente mais tarde.
        </p>
      </Card>
    )
  }

  if (isLoading || !status || !status.blocked) {
    return <div className="min-h-screen bg-gray-100" />
  }

  const invoice = status.isCompanyAdmin && status.blockReason !== 'MANUAL' ? status.openInvoice : null

  return (
    <Card>
      {invoice ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-gray-600">
            O acesso foi suspenso por falta de pagamento da assinatura.
          </p>
          <div className="rounded-lg bg-gray-50 p-4 text-left">
            <p className="text-sm text-gray-600">
              Valor: <span className="font-semibold text-gray-900">{brl.format(invoice.value)}</span>
            </p>
            <p className="text-sm text-gray-600">
              Vencimento: <span className="font-semibold text-gray-900">{formatBillingDate(invoice.dueDate)}</span>
            </p>
          </div>
          {invoice.invoiceUrl ? (
            <a
              href={invoice.invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
            >
              Pagar fatura
            </a>
          ) : (
            <p className="text-sm text-gray-600">
              {suspendedMessage(status.isCompanyAdmin, status.blockReason)}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-600">
          {suspendedMessage(status.isCompanyAdmin, status.blockReason)}
        </p>
      )}
    </Card>
  )
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-lg">
        <h1 className="text-2xl font-bold text-gray-900">Acesso suspenso</h1>
        {children}
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="mt-6 w-full rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50"
        >
          Sair
        </button>
      </div>
    </div>
  )
}
