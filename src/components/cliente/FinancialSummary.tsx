'use client'

interface Props {
  totalSpent: number
  ordersCount: number
  yearSpent: number
  yearOrdersCount: number
  activePackages: number
  remainingUses: number
  costPerKm: number | null
}

function formatCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export default function FinancialSummary({
  totalSpent,
  ordersCount,
  yearSpent,
  yearOrdersCount,
  activePackages,
  remainingUses,
  costPerKm,
}: Props) {
  const cards = [
    {
      label: 'Total gasto',
      value: formatCurrency(totalSpent),
      sub: `${ordersCount} ordens de serviço`,
    },
    {
      label: 'Custo por km',
      value: costPerKm !== null ? formatCurrency(costPerKm) : '—',
      sub: costPerKm !== null ? 'baseado no Strava' : 'Conecte o Strava',
    },
    {
      label: `Gasto em ${new Date().getFullYear()}`,
      value: formatCurrency(yearSpent),
      sub: `${yearOrdersCount} serviços`,
    },
    {
      label: 'Pacotes ativos',
      value: String(activePackages),
      sub: `${remainingUses} usos restantes`,
    },
  ]

  return (
    <section className="rounded-2xl bg-white shadow-lg shadow-gray-200/60">
      <div className="border-b border-gray-100 px-5 py-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-gray-900">
          <svg className="h-4 w-4 text-gray-400" viewBox="0 0 20 20" fill="currentColor">
            <path d="M10.75 10.818v2.614A3.13 3.13 0 0011.888 13c.482-.315.612-.648.612-.875 0-.227-.13-.56-.612-.875a3.13 3.13 0 00-1.138-.432zM8.33 8.62c.053.055.115.11.184.164.208.16.46.284.736.363V6.603a2.45 2.45 0 00-.35.13c-.14.065-.27.143-.386.233-.377.292-.514.627-.514.909 0 .184.058.39.202.592.037.051.08.102.128.152z" />
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-6a.75.75 0 01.75.75v.316a3.78 3.78 0 011.653.713c.426.33.744.74.925 1.2a.75.75 0 01-1.395.55 1.35 1.35 0 00-.447-.563 2.187 2.187 0 00-.736-.363V9.3c.514.153.983.37 1.388.636.669.44 1.112 1.07 1.112 1.812 0 .742-.443 1.372-1.112 1.812-.405.266-.874.483-1.388.636v.3a.75.75 0 01-1.5 0v-.3a3.78 3.78 0 01-1.653-.713 3.33 3.33 0 01-.925-1.2.75.75 0 011.395-.55c.12.303.295.527.447.563.217.144.472.26.736.363v-2.845a3.782 3.782 0 01-1.388-.636C5.943 8.84 5.5 8.21 5.5 7.468c0-.742.443-1.372 1.112-1.812.405-.266.874-.483 1.388-.636V4.75A.75.75 0 0110 4z" clipRule="evenodd" />
          </svg>
          Resumo financeiro
        </h2>
      </div>
      <div className="grid grid-cols-2 gap-px bg-gray-100 overflow-hidden rounded-b-2xl">
        {cards.map((c) => (
          <div key={c.label} className="bg-white p-4">
            <p className="text-[11px] font-medium uppercase tracking-wider text-gray-400">{c.label}</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-gray-900">{c.value}</p>
            <p className="mt-0.5 text-xs text-gray-400">{c.sub}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
