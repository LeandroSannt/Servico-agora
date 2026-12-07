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
    <section className="rounded-xl bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-gray-700">Resumo financeiro</h2>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border border-gray-100 p-3">
            <p className="text-xs text-gray-500">{c.label}</p>
            <p className="mt-0.5 text-lg font-semibold text-gray-900">{c.value}</p>
            <p className="text-xs text-gray-400">{c.sub}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
