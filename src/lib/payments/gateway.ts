import { randomBytes } from 'node:crypto'
import prisma from '@/lib/prisma'
import { decryptSecret, encryptSecret, secretLast4 } from '@/lib/crypto/secrets'
import { createAsaasClient } from '@/lib/asaas/client'
import type { AsaasClient } from '@/lib/asaas/client'
import { mockAsaasClient } from '@/lib/asaas/mock'
import type { OrderPayment } from '@prisma/client'
import { closeChargeWith } from '@/lib/payments/close-charge'

import { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS } from '@/lib/payments/labels'
import type { GatewayStatus, WebhookState } from '@/lib/payments/labels'
import { NO_PRICING, feesToPricing, type ChargePricing } from '@/lib/payments/labels'

export { GATEWAY_STATUS_LABELS, WEBHOOK_STATE_LABELS }
export type { GatewayStatus, WebhookState }

export type GatewayView = {
  status: GatewayStatus
  enabled: boolean
  apiKeyLast4: string | null
  maxInstallments: number
  // Taxas do Asaas da conta da matriz (embutidas quando a OS repassa) e quando foram lidas
  pricing: ChargePricing
  feesCheckedAt: string | null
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

type Decimalish = number | { toString(): string }

type ConfigRow = {
  enabled: boolean
  apiKeyEncrypted: string | null
  apiKeyLast4: string | null
  webhookTokenEncrypted: string | null
  asaasWebhookId: string | null
  maxInstallments: number
  connectedAt: Date | null
  pixFee?: Decimalish
  cardFeePercent1x?: Decimalish
  cardFeePercent2to6?: Decimalish
  cardFeePercent7to12?: Decimalish
  cardFeeFixed?: Decimalish
  feesCheckedAt?: Date | null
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

const PRICING_KEYS = Object.keys(NO_PRICING) as (keyof ChargePricing)[]

// Taxas do Asaas da matriz (zero enquanto não lidas)
export function pricingFrom(cfg: Partial<Record<keyof ChargePricing, Decimalish | null>> | null): ChargePricing {
  const out = { ...NO_PRICING }
  for (const k of PRICING_KEYS) {
    const v = cfg?.[k]
    out[k] = v === null || v === undefined ? 0 : Number(v)
  }
  return out
}

function toView(cfg: ConfigRow | null): GatewayView {
  return {
    status: gatewayStatus(cfg),
    enabled: cfg?.enabled ?? false,
    apiKeyLast4: cfg?.apiKeyLast4 ?? null,
    maxInstallments: cfg?.maxInstallments ?? 1,
    pricing: pricingFrom(cfg),
    feesCheckedAt: cfg?.feesCheckedAt ? cfg.feesCheckedAt.toISOString() : null,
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

// Cobranças abertas morrem com a chave. Lê as pendentes ANTES de trocar/limpar a configuração
// (as criadas depois já são da chave nova) e fecha DEPOIS, com o cliente da chave antiga:
// cancelamento recusado por cobrança já paga baixa a OS por ela (mesmo caminho da OS).
function pendingCharges(companyId: string) {
  return prisma.orderPayment.findMany({ where: { companyId, status: 'PENDING' } })
}

async function closePendingCharges(pending: OrderPayment[], oldClient: AsaasClient | null) {
  for (const p of pending) {
    try {
      await closeChargeWith(p, oldClient)
    } catch (e) {
      console.error(`[gateway] falha ao fechar cobrança da OS ${p.orderId}`, e instanceof Error ? e.message : e)
    }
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
  const keyChanged = !!cfg.apiKeyEncrypted && oldKey !== apiKey
  const pending = keyChanged ? await pendingCharges(companyId) : []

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
  if (keyChanged) {
    await closePendingCharges(pending, oldKey ? clientFor(oldKey) : null)
    await prisma.client.updateMany({
      where: { store: { companyId }, asaasCustomerId: { not: null } },
      data: { asaasCustomerId: null },
    })
  }
  if (cfg.asaasWebhookId && cfg.asaasWebhookId !== hook.id) {
    // O webhook antigo pode estar em outra conta Asaas (chave trocada): é só uma limpeza.
    await tryDeleteWebhook(oldKey ? clientFor(oldKey) : client, cfg.asaasWebhookId, companyId)
  }
  // Taxas da conta nova: sem elas a cobrança sai sem taxa embutida, então só registra a falha
  try {
    return await refreshGatewayFees(companyId, client)
  } catch (e) {
    console.error(`[gateway] falha ao ler as taxas do Asaas da empresa ${companyId} (status ${errStatus(e)})`)
    return toView(updated)
  }
}

// Lê as taxas do contrato Asaas da matriz e guarda (usadas quando a OS repassa as taxas ao cliente)
export async function refreshGatewayFees(companyId: string, client?: AsaasClient | null): Promise<GatewayView> {
  const asaas = client ?? (await companyAsaasClient(companyId))
  if (!asaas) throw new GatewayNotEnabledError()
  const pricing = feesToPricing(await asaas.getAccountFees())
  const updated = await prisma.paymentGatewayConfig.update({
    where: { companyId },
    data: { ...pricing, feesCheckedAt: new Date() },
  })
  return toView(updated)
}

export async function disconnectGatewayKey(companyId: string): Promise<GatewayView> {
  const cfg = await loadConfig(companyId)
  if (!cfg) return toView(null)
  const oldKey = cfg.apiKeyEncrypted ? safeDecrypt(cfg.apiKeyEncrypted) : null
  const client = oldKey ? clientFor(oldKey) : null
  const pending = cfg.apiKeyEncrypted ? await pendingCharges(companyId) : []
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
  await closePendingCharges(pending, client)
  // O webhook antigo só sai depois: um pagamento que chegue enquanto as cobranças fecham ainda é conciliado
  if (client && cfg.asaasWebhookId) await tryDeleteWebhook(client, cfg.asaasWebhookId, companyId)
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
      // Aproveita a checagem diária para atualizar as taxas (promoções do Asaas vencem)
      await refreshGatewayFees(companyId).catch((e) =>
        console.error(`[gateway] falha ao atualizar taxas da empresa ${companyId} (status ${errStatus(e)})`)
      )
      if (view.webhookState === 'PAUSADO' || view.webhookState === 'REMOVIDO') paused++
    } catch (e) {
      console.error(`[gateway] falha ao checar webhook da empresa ${companyId} (status ${errStatus(e)})`)
    }
  }
  return { checked, paused }
}
