// Tipos e rótulos sem dependências de servidor: a tela também os usa
export type GatewayStatus = 'DESLIGADO' | 'AGUARDANDO_CHAVE' | 'ATIVO'
export type WebhookState = 'OK' | 'PAUSADO' | 'REMOVIDO'

export const GATEWAY_STATUS_LABELS: Record<GatewayStatus, string> = {
  DESLIGADO: 'Desligado',
  AGUARDANDO_CHAVE: 'Liberado, aguardando a chave',
  ATIVO: 'Ativo',
}

export const WEBHOOK_STATE_LABELS: Record<WebhookState, string> = {
  OK: 'Webhook funcionando',
  PAUSADO: 'Webhook pausado no Asaas',
  REMOVIDO: 'Webhook removido no Asaas',
}

// Parcela = total / n arredondado para baixo em centavos; a diferença vai na última parcela (como o Asaas)
export function installmentValue(total: number, count: number): number {
  return Math.floor(Math.round(total * 100) / Math.max(1, count)) / 100
}

// Taxas do contrato Asaas da matriz (lidas da conta), embutidas no valor cobrado quando a OS repassa
export type ChargePricing = {
  pixFee: number
  cardFeePercent1x: number
  cardFeePercent2to6: number
  cardFeePercent7to12: number
  cardFeeFixed: number
}

export const NO_PRICING: ChargePricing = {
  pixFee: 0,
  cardFeePercent1x: 0,
  cardFeePercent2to6: 0,
  cardFeePercent7to12: 0,
  cardFeeFixed: 0,
}

function cardFeePercent(p: ChargePricing, installments: number): number {
  if (installments <= 1) return p.cardFeePercent1x
  if (installments <= 6) return p.cardFeePercent2to6
  return p.cardFeePercent7to12
}

// Valor cobrado do cliente com a taxa do Asaas embutida: calculado para que, descontada a taxa,
// a loja receba o valor cheio da OS. Arredonda para cima.
export function chargeTotal(
  base: number,
  method: 'PIX' | 'CREDIT_CARD',
  installments: number,
  p: ChargePricing
): number {
  const card = method === 'CREDIT_CARD'
  const n = card ? Math.max(1, installments) : 1
  const target = base
  const fixed = card ? p.cardFeeFixed : p.pixFee
  const percent = card ? cardFeePercent(p, n) : 0
  const gross = (target + fixed) / (1 - percent / 100)
  return Math.ceil(Math.round(gross * 1e6) / 1e4) / 100
}

// Taxas do Asaas no formato de GET /myAccount/fees (só o que o cálculo usa)
export type AccountFeesInput = {
  creditCard: {
    operationValue: number
    oneInstallmentPercentage: number
    upToSixInstallmentsPercentage: number
    upToTwelveInstallmentsPercentage: number
    discountOneInstallmentPercentage?: number | null
    discountUpToSixInstallmentsPercentage?: number | null
    discountUpToTwelveInstallmentsPercentage?: number | null
    hasValidDiscount?: boolean
    discountExpiration?: string | null
  }
  pix: { fixedFeeValue: number | null; fixedFeeValueWithDiscount?: number | null; discountExpiration?: string | null }
}

// "YYYY-MM-DD HH:mm:ss" do Asaas é horário de Brasília
function asaasDate(s: string | null | undefined): Date | null {
  if (!s) return null
  const d = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? `${s.replace(' ', 'T')}-03:00` : s)
  return Number.isNaN(d.getTime()) ? null : d
}

// Taxas que valem agora (as promocionais enquanto não vencem), no formato do cálculo
export function feesToPricing(fees: AccountFeesInput, now: Date = new Date()): ChargePricing {
  const cc = fees.creditCard
  const ccExp = asaasDate(cc.discountExpiration)
  const ccDiscount = !!cc.hasValidDiscount && (!ccExp || ccExp > now)
  const pick = (normal: number, discount: number | null | undefined) =>
    ccDiscount && typeof discount === 'number' ? discount : normal
  const pixExp = asaasDate(fees.pix.discountExpiration)
  const pixDiscount =
    typeof fees.pix.fixedFeeValueWithDiscount === 'number' && !!pixExp && pixExp > now
  return {
    pixFee: (pixDiscount ? fees.pix.fixedFeeValueWithDiscount : fees.pix.fixedFeeValue) ?? 0,
    cardFeePercent1x: pick(cc.oneInstallmentPercentage, cc.discountOneInstallmentPercentage),
    cardFeePercent2to6: pick(cc.upToSixInstallmentsPercentage, cc.discountUpToSixInstallmentsPercentage),
    cardFeePercent7to12: pick(cc.upToTwelveInstallmentsPercentage, cc.discountUpToTwelveInstallmentsPercentage),
    cardFeeFixed: cc.operationValue ?? 0,
  }
}
