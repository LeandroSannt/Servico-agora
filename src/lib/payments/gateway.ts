import { randomBytes } from 'node:crypto'
import prisma from '@/lib/prisma'
import { decryptSecret, encryptSecret, secretLast4 } from '@/lib/crypto/secrets'
import { createAsaasClient } from '@/lib/asaas/client'
import type { AsaasClient } from '@/lib/asaas/client'
import { mockAsaasClient } from '@/lib/asaas/mock'

import { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS } from '@/lib/payments/labels'
import type { GatewayStatus, WebhookState } from '@/lib/payments/labels'

export { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS }
export type { GatewayStatus, WebhookState }

export type GatewayView = {
  status: GatewayStatus
  enabled: boolean
  apiKeyLast4: string | null
  maxInstallments: number
  connectedAt: string | null
  webhookState: WebhookState | null
  webhookCheckedAt: string | null
}

export class GatewayNotEnabledError extends Error {
  constructor() {
    super('Pagamento pelo gateway não liberado para esta empresa')
    this.name = 'GatewayNotEnabledError'
  }
}

export class GatewayInputError extends Error {
  constructor(message = 'O máximo de parcelas deve ser de 1 a 12') {
    super(message)
    this.name = 'GatewayInputError'
  }
}

type ConfigRow = {
  enabled: boolean
  apiKeyEncrypted: string | null
  apiKeyLast4: string | null
  webhookTokenEncrypted: string | null
  asaasWebhookId: string | null
  maxInstallments: number
  connectedAt: Date | null
  webhookState: string | null
  webhookCheckedAt: Date | null
}

export function gatewayStatus(
  cfg: { enabled: boolean; apiKeyEncrypted: string | null; asaasWebhookId: string | null } | null
): GatewayStatus {
  if (!cfg || !cfg.enabled) return 'DESLIGADO'
  if (!cfg.apiKeyEncrypted || !cfg.asaasWebhookId) return 'AGUARDANDO_CHAVE'
  return 'ATIVO'
}

export function webhookStateFrom(w: { enabled: boolean; interrupted: boolean } | null): WebhookState {
  if (!w) return 'REMOVIDO'
  if (w.interrupted || !w.enabled) return 'PAUSADO'
  return 'OK'
}

function toView(cfg: ConfigRow | null): GatewayView {
  return {
    status: gatewayStatus(cfg),
    enabled: cfg?.enabled ?? false,
    apiKeyLast4: cfg?.apiKeyLast4 ?? null,
    maxInstallments: cfg?.maxInstallments ?? 1,
    connectedAt: cfg?.connectedAt ? cfg.connectedAt.toISOString() : null,
    webhookState: (cfg?.webhookState as WebhookState | null) ?? null,
    webhookCheckedAt: cfg?.webhookCheckedAt ? cfg.webhookCheckedAt.toISOString() : null,
  }
}

function errStatus(e: unknown): string {
  const s = (e as { status?: unknown } | null)?.status
  return typeof s === 'number' ? String(s) : 'desconhecido'
}

function clientFor(apiKey: string): AsaasClient {
  if (process.env.ASAAS_MOCK === 'true') return mockAsaasClient()
  return createAsaasClient(apiKey, process.env.ASAAS_ENV)
}

function loadConfig(companyId: string) {
  return prisma.paymentGatewayConfig.findUnique({ where: { companyId } })
}

export async function loadGatewayView(companyId: string): Promise<GatewayView> {
  return toView(await loadConfig(companyId))
}

export async function setGatewayEnabled(companyId: string, enabled: boolean): Promise<GatewayStatus> {
  const cfg = await prisma.paymentGatewayConfig.upsert({
    where: { companyId },
    create: { companyId, enabled },
    update: { enabled },
  })
  return gatewayStatus(cfg)
}

async function webhookEmail(companyId: string): Promise<string> {
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { email: true } })
  if (company?.email?.trim()) return company.email.trim()
  const admin = await prisma.user.findFirst({
    where: { companyId, role: 'COMPANY_ADMIN', isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { email: true },
  })
  if (admin?.email) return admin.email
  throw new Error('Cadastre o e-mail da empresa antes de conectar o Asaas')
}

function webhookUrl(companyId: string): string {
  const base = (process.env.ASAAS_WEBHOOK_BASE_URL || process.env.AUTH_URL || '').replace(/\/+$/, '')
  if (!base) throw new Error('Defina AUTH_URL ou ASAAS_WEBHOOK_BASE_URL para registrar o webhook')
  return `${base}/api/webhooks/asaas/empresa/${companyId}`
}

function validateInstallments(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new GatewayInputError()
}

// Cria o webhook no Asaas e devolve os dados a gravar (segredos já cifrados).
async function createCompanyWebhook(client: AsaasClient, target: { url: string; email: string }) {
  const token = randomBytes(32).toString('hex')
  const { id } = await client.createWebhook({ ...target, authToken: token })
  return { id, webhookTokenEncrypted: encryptSecret(token) }
}

async function tryDeleteWebhook(client: AsaasClient, webhookId: string, companyId: string) {
  try {
    await client.deleteWebhook(webhookId)
  } catch (e) {
    console.error(`[gateway] falha ao apagar webhook antigo da empresa ${companyId} (status ${errStatus(e)})`)
  }
}

// Cobranças abertas morrem com a chave: cancela no Asaas com a chave antiga (falha só logada)
// e fecha as linhas locais para a OS poder gerar outra
async function cancelPendingCharges(companyId: string, oldClient: AsaasClient | null) {
  const pending = await prisma.orderPayment.findMany({
    where: { companyId, status: 'PENDING' },
    select: { id: true, orderId: true, asaasPaymentId: true, asaasInstallmentId: true },
  })
  for (const p of pending) {
    if (oldClient) {
      try {
        if (p.asaasInstallmentId) await oldClient.cancelInstallment(p.asaasInstallmentId)
        else if (p.asaasPaymentId) await oldClient.cancelPayment(p.asaasPaymentId)
      } catch (e) {
        console.error(`[gateway] falha ao cancelar cobrança da OS ${p.orderId} no Asaas (status ${errStatus(e)})`)
      }
    }
    await prisma.orderPayment.updateMany({
      where: { id: p.id, status: 'PENDING' },
      data: { status: 'CANCELED', openForOrderId: null },
    })
  }
}

function safeDecrypt(stored: string): string | null {
  try {
    return decryptSecret(stored)
  } catch {
    return null
  }
}

export async function connectGatewayKey(
  companyId: string,
  input: { apiKey?: string; maxInstallments: number }
): Promise<GatewayView> {
  const cfg = await loadConfig(companyId)
  if (!cfg || !cfg.enabled) throw new GatewayNotEnabledError()
  validateInstallments(input.maxInstallments)

  const apiKey = input.apiKey?.trim()
  if (!apiKey) {
    const updated = await prisma.paymentGatewayConfig.update({
      where: { companyId },
      data: { maxInstallments: input.maxInstallments },
    })
    return toView(updated)
  }

  // Resolve destino do webhook antes de falar com o Asaas
  const target = { url: webhookUrl(companyId), email: await webhookEmail(companyId) }
  const client = clientFor(apiKey)
  await client.checkAccess()
  const hook = await createCompanyWebhook(client, target)

  // Chave trocada (outra conta Asaas): as cobranças e os clientes da conta antiga não valem na nova
  const oldKey = cfg.apiKeyEncrypted ? safeDecrypt(cfg.apiKeyEncrypted) : null
  if (cfg.apiKeyEncrypted && oldKey !== apiKey) {
    await cancelPendingCharges(companyId, oldKey ? clientFor(oldKey) : null)
    await prisma.client.updateMany({
      where: { store: { companyId }, asaasCustomerId: { not: null } },
      data: { asaasCustomerId: null },
    })
  }

  const now = new Date()
  const updated = await prisma.paymentGatewayConfig.update({
    where: { companyId },
    data: {
      apiKeyEncrypted: encryptSecret(apiKey),
      apiKeyLast4: secretLast4(apiKey),
      webhookTokenEncrypted: hook.webhookTokenEncrypted,
      asaasWebhookId: hook.id,
      maxInstallments: input.maxInstallments,
      connectedAt: now,
      webhookState: 'OK',
      webhookCheckedAt: now,
    },
  })
  if (cfg.asaasWebhookId && cfg.asaasWebhookId !== hook.id) {
    // O webhook antigo pode estar em outra conta Asaas (chave trocada): é só uma limpeza.
    await tryDeleteWebhook(oldKey ? clientFor(oldKey) : client, cfg.asaasWebhookId, companyId)
  }
  return toView(updated)
}

export async function disconnectGatewayKey(companyId: string): Promise<GatewayView> {
  const cfg = await loadConfig(companyId)
  if (!cfg) return toView(null)
  const oldKey = cfg.apiKeyEncrypted ? safeDecrypt(cfg.apiKeyEncrypted) : null
  const client = oldKey ? clientFor(oldKey) : null
  if (cfg.apiKeyEncrypted) await cancelPendingCharges(companyId, client)
  if (client && cfg.asaasWebhookId) await tryDeleteWebhook(client, cfg.asaasWebhookId, companyId)
  const updated = await prisma.paymentGatewayConfig.update({
    where: { companyId },
    data: {
      apiKeyEncrypted: null,
      apiKeyLast4: null,
      webhookTokenEncrypted: null,
      asaasWebhookId: null,
      connectedAt: null,
      webhookState: null,
      webhookCheckedAt: null,
    },
  })
  return toView(updated)
}

export async function companyAsaasClient(companyId: string): Promise<AsaasClient | null> {
  if (process.env.ASAAS_MOCK === 'true') return mockAsaasClient()
  const cfg = await loadConfig(companyId)
  if (!cfg?.apiKeyEncrypted) return null
  return createAsaasClient(decryptSecret(cfg.apiKeyEncrypted), process.env.ASAAS_ENV)
}

export async function companyWebhookToken(companyId: string): Promise<string | null> {
  const cfg = await loadConfig(companyId)
  if (!cfg?.webhookTokenEncrypted) return null
  return decryptSecret(cfg.webhookTokenEncrypted)
}

export async function checkGatewayWebhook(companyId: string): Promise<GatewayView> {
  const cfg = await loadConfig(companyId)
  if (!cfg?.apiKeyEncrypted || !cfg.asaasWebhookId) return toView(cfg)
  const client = clientFor(decryptSecret(cfg.apiKeyEncrypted))
  const state = webhookStateFrom(await client.getWebhook(cfg.asaasWebhookId))
  const updated = await prisma.paymentGatewayConfig.update({
    where: { companyId },
    data: { webhookState: state, webhookCheckedAt: new Date() },
  })
  return toView(updated)
}

export async function reactivateGatewayWebhook(companyId: string): Promise<GatewayView> {
  const cfg = await loadConfig(companyId)
  if (!cfg?.apiKeyEncrypted || !cfg.asaasWebhookId) return toView(cfg)
  const client = clientFor(decryptSecret(cfg.apiKeyEncrypted))
  if (cfg.webhookState === 'PAUSADO') {
    await client.reactivateWebhook(cfg.asaasWebhookId)
  } else if (cfg.webhookState === 'REMOVIDO') {
    const target = { url: webhookUrl(companyId), email: await webhookEmail(companyId) }
    const hook = await createCompanyWebhook(client, target)
    await prisma.paymentGatewayConfig.update({
      where: { companyId },
      data: { asaasWebhookId: hook.id, webhookTokenEncrypted: hook.webhookTokenEncrypted },
    })
  }
  return checkGatewayWebhook(companyId)
}

export async function checkAllGatewayWebhooks(): Promise<{ checked: number; paused: number }> {
  const rows = await prisma.paymentGatewayConfig.findMany({
    where: { apiKeyEncrypted: { not: null }, asaasWebhookId: { not: null } },
    select: { companyId: true },
  })
  let checked = 0
  let paused = 0
  for (const { companyId } of rows) {
    try {
      const view = await checkGatewayWebhook(companyId)
      checked++
      if (view.webhookState === 'PAUSADO' || view.webhookState === 'REMOVIDO') paused++
    } catch (e) {
      console.error(`[gateway] falha ao checar webhook da empresa ${companyId} (status ${errStatus(e)})`)
    }
  }
  return { checked, paused }
}
