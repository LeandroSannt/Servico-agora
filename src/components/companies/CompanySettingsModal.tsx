'use client'

import { useState, type ComponentType } from 'react'
import { CreditCard, Wallet } from 'lucide-react'
import { Modal } from '@/components/ui'
import { SubscriptionPanel } from '@/components/billing/SubscriptionPanel'
import CompanyGatewayPanel from '@/components/payments/CompanyGatewayPanel'
import { formatCNPJ } from '@/lib/utils'

// Configurações da matriz (super admin). Cada configuração é uma aba:
// para uma nova (ex.: WhatsApp bot), basta acrescentar um item em TABS.
export type CompanySettingsTab = 'assinatura' | 'pagamento'

const TABS: { key: CompanySettingsTab; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { key: 'assinatura', label: 'Assinatura', icon: CreditCard },
  { key: 'pagamento', label: 'Pagamento da OS', icon: Wallet },
]

export default function CompanySettingsModal({
  company,
  initialTab = 'assinatura',
  onClose,
}: {
  company: { id: string; name: string; cnpj: string | null }
  initialTab?: CompanySettingsTab
  onClose: () => void
}) {
  const [tab, setTab] = useState<CompanySettingsTab>(initialTab)

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Configurações · ${company.name}`}
      description={company.cnpj ? `CNPJ ${formatCNPJ(company.cnpj)}` : undefined}
      size="full"
    >
      <div className="mb-5 border-b border-gray-200">
        <nav className="-mb-px flex gap-6 overflow-x-auto" role="tablist">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`whitespace-nowrap border-b-2 px-1 py-3 text-sm font-medium ${
                tab === key
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              }`}
            >
              <Icon className="mr-2 inline h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'assinatura' && <SubscriptionPanel companyId={company.id} />}
      {tab === 'pagamento' && (
        <div className="max-w-xl">
          <CompanyGatewayPanel companyId={company.id} />
        </div>
      )}
    </Modal>
  )
}
