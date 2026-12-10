// Linhas do "comprovante" da OS (detalhe pensado para print no celular). Funções puras.

export interface ReceiptServiceInput {
  id: string
  serviceName: string
  price: number | string
  quantity: number
  packageUsage?: { quantity: number } | null
  /** Serviço feito mas não cobrado (cortesia). */
  notCharged?: boolean | null
  /** Equipamentos em que o serviço foi feito. */
  equipments?: { equipment: { id: string; name: string } }[] | null
}

export interface ReceiptProductInput {
  id: string
  name: string
  quantity: number
  unitPrice: number | string
  /** Equipamentos para os quais o produto foi vendido. */
  equipments?: { equipment: { id: string; name: string } }[] | null
}

export interface ReceiptLine {
  key: string
  name: string
  /** Coluna do meio: "50,00", "2x 50,00", "PACOTE"... */
  detail: string
  /** Valor cobrado na linha (o que o pacote cobre não entra). */
  amount: number
  /** Nomes dos equipamentos do serviço ou produto (vazio quando não há). */
  equipments: string[]
}

/** 1234.5 -> "1.234,50" (sem o "R$", como na coluna do meio da planilha). */
export function formatNumberBR(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export interface ReceiptOptions {
  /** Funcionário: a coluna do meio mostra só a quantidade ("2x"), sem preço. */
  hideValues?: boolean
}

export function buildReceiptLines(
  services: ReceiptServiceInput[],
  products: ReceiptProductInput[] = [],
  { hideValues = false }: ReceiptOptions = {}
): ReceiptLine[] {
  const unitDetail = (quantity: number, unit: number): string => {
    if (hideValues) return `${quantity}x`
    return quantity > 1 ? `${quantity}x ${formatNumberBR(unit)}` : formatNumberBR(unit)
  }

  const serviceLines = services.map((s): ReceiptLine => {
    const price = Number(s.price)
    const covered = Math.min(s.quantity, Math.max(0, s.packageUsage?.quantity ?? 0))
    const charged = s.quantity - covered
    // Cortesia: a parte que seria cobrada aparece como "NÃO COBRADO" e vale 0
    const chargedDetail = s.notCharged
      ? charged > 1 ? `${charged}x NÃO COBRADO` : 'NÃO COBRADO'
      : unitDetail(charged, price)
    let detail: string
    if (covered === 0) detail = chargedDetail
    else if (charged === 0) detail = covered > 1 ? `${covered}x PACOTE` : 'PACOTE'
    else detail = `${chargedDetail} + ${covered} PACOTE`
    const equipments = (s.equipments ?? []).map((e) => e.equipment.name)
    const amount = s.notCharged ? 0 : price * charged
    return { key: `s-${s.id}`, name: s.serviceName, detail, amount, equipments }
  })

  const productLines = products.map((p): ReceiptLine => {
    const unit = Number(p.unitPrice)
    const equipments = (p.equipments ?? []).map((e) => e.equipment.name)
    return { key: `p-${p.id}`, name: p.name, detail: unitDetail(p.quantity, unit), amount: unit * p.quantity, equipments }
  })

  return [...serviceLines, ...productLines]
}

export function receiptSubtotal(lines: ReceiptLine[]): number {
  return Math.round(lines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100
}
