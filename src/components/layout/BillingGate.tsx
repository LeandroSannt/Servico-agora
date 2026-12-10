'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useBillingStatus } from '@/hooks/api/use-subscriptions'
import { overdueBannerText } from '@/lib/billing/banner'

// Bloqueia a área autenticada de empresas com assinatura bloqueada e avisa sobre fatura em atraso.
// Se o status falhar, renderiza os filhos: quem impõe o bloqueio é a API.
export default function BillingGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { data: status } = useBillingStatus()

  useEffect(() => {
    if (status?.blocked) router.replace('/assinatura-pendente')
  }, [status?.blocked, router])

  if (status?.blocked) return null

  const bannerText = status ? overdueBannerText(status) : null
  const invoiceUrl = status?.openInvoice?.invoiceUrl

  return (
    <>
      {bannerText && (
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-amber-800">{bannerText}</p>
          {invoiceUrl && (
            <a
              href={invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700"
            >
              Ver fatura
            </a>
          )}
        </div>
      )}
      {children}
    </>
  )
}
