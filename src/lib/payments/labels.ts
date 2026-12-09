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
