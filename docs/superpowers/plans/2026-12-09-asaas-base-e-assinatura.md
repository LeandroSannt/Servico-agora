# Asaas: base comum e assinatura das empresas — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O super admin cria e acompanha a assinatura mensal de cada empresa na conta Asaas dele, e empresas com fatura vencida além da tolerância ficam bloqueadas até pagar.

**Architecture:** Um cliente HTTP fino do Asaas (com modo simulado) em `src/lib/asaas/`. As regras de situação e bloqueio são funções puras em `src/lib/billing/`, testadas com vitest; o bloqueio é calculado a cada requisição dentro de `requireAuth()`, sem agendador. O webhook do Asaas mantém as faturas locais, com tabela de eventos para ignorar repetições.

**Tech Stack:** Next.js 14 (App Router), Prisma 7 + Postgres, NextAuth v5 (JWT), vitest, nodemailer, API v3 do Asaas.

**Spec:** `docs/superpowers/specs/2026-12-09-pagamentos-asaas-design.md` (seções "Base comum" e "Fase 1"). A Fase 2 (pagamento da OS) e a criptografia de chaves por empresa ficam para o plano seguinte, porque só a Fase 2 guarda chave de terceiros.

## Global Constraints

- Branch nova a partir de `origin/main`; push em `main` faz deploy. Um PR para este plano.
- Produção aplica o schema com `prisma db push --accept-data-loss` no start do container: só mudanças aditivas (tabelas e enums novos; nenhuma coluna existente alterada ou removida).
- Banco local na porta 5434, Next na 3001. `npm test` roda o vitest; `npx prisma db push --config prisma/prisma.config.ts` aplica o schema local. Não rodar `next build` com o dev server ligado.
- Testes automatizados só de funções puras (padrão do repositório: `src/lib/**/__tests__/*.test.ts`). Rotas são verificadas à mão com `ASAAS_MOCK=true`.
- Tolerância: 7 dias após o vencimento, em `BILLING_GRACE_DAYS`. Avisos: no vencimento (evento do Asaas) e 2 dias antes do bloqueio.
- Datas de vencimento são datas puras (`@db.Date`); "hoje" é sempre o dia em `America/Sao_Paulo`.
- `SUPER_ADMIN` e usuário sem `companyId` nunca são bloqueados. Link público da OS (`/os/`, `/api/public/`), área do cliente (`/cliente`, `/api/cliente/`) e webhooks nunca passam pelo bloqueio.
- A chave do Asaas e os tokens nunca aparecem em log nem em resposta de API.
- Webhook sem token válido responde 401; com token válido responde 200 mesmo para evento desconhecido (o Asaas pausa a fila após erros repetidos).
- Textos de tela e e-mail em português. Sem dependências novas.
- Antes de usar um endpoint do Asaas, conferir o formato na documentação (`docs.asaas.com`): os campos abaixo vêm do conhecimento do autor do plano, não de teste.

## Review Focus

1. Eventos fora de ordem: `PAYMENT_OVERDUE` chegando depois de `PAYMENT_RECEIVED` da mesma fatura → continua paga, empresa não bloqueia. (Task 4)
2. Mesmo evento entregue duas vezes → processado uma vez, sem e-mail repetido. (Task 4)
3. Empresa com duas faturas vencidas que paga só a mais nova → continua bloqueada pela mais antiga. (Task 2)
4. Asaas fora do ar no meio da criação (cliente criado, assinatura falha) → nova tentativa reaproveita o cliente e não deixa assinatura local pela metade. (Task 5)
5. Liberação manual com data já passada, ou bloqueio manual junto com liberação válida → bloqueio manual vence; liberação vencida não libera. (Task 2)

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `prisma/schema.prisma` | models `CompanySubscription`, `SubscriptionInvoice`, `AsaasWebhookEvent`; enum `InvoiceStatus` |
| `src/lib/asaas/client.ts` | chamadas HTTP ao Asaas e fábrica `platformAsaas()` |
| `src/lib/asaas/mock.ts` | implementação simulada (`ASAAS_MOCK=true`) |
| `src/lib/asaas/types.ts` | tipos de cobrança e de evento de webhook |
| `src/lib/billing/dates.ts` | dia de hoje em São Paulo, próximo vencimento, data de bloqueio |
| `src/lib/billing/state.ts` | situação e bloqueio (função pura) |
| `src/lib/billing/webhook.ts` | de evento do Asaas para mudança de fatura (função pura) |
| `src/lib/billing/service.ts` | operações com banco + Asaas: criar, alterar, cancelar, sincronizar, bloquear, liberar, carregar estado |
| `src/lib/billing/emails.ts` | modelos dos dois e-mails e destinatários |
| `src/app/api/webhooks/asaas/platform/route.ts` | webhook da conta do dono |
| `src/app/api/admin/subscriptions/route.ts` e `[companyId]/route.ts` | API do super admin |
| `src/app/api/billing/status/route.ts` | situação da empresa do usuário logado |
| `src/app/api/cron/billing-reminders/route.ts` | rotina diária do segundo aviso |
| `src/app/(authenticated)/admin/assinaturas/page.tsx` | tela do super admin |
| `src/app/assinatura-pendente/page.tsx` | tela de empresa bloqueada |
| `src/components/layout/BillingGate.tsx` | redireciona bloqueados e mostra a faixa de atraso |
| `src/hooks/api/use-subscriptions.ts` | hooks react-query das rotas acima |

---

### Task 1: Schema e variáveis de ambiente

**Files:**
- Modify: `prisma/schema.prisma` (relação nova em `Company`; models no fim do arquivo)
- Modify: `.env.example`

**Interfaces:**
- Produces: `prisma.companySubscription`, `prisma.subscriptionInvoice`, `prisma.asaasWebhookEvent`, enum `InvoiceStatus`.

- [ ] **Step 1: Acrescentar ao schema**

```prisma
enum InvoiceStatus {
  PENDING
  PAID
  OVERDUE
  CANCELED
  REFUNDED
}

// Assinatura da empresa cobrada pelo dono do sistema (conta Asaas da plataforma)
model CompanySubscription {
  id        String  @id @default(cuid())
  companyId String  @unique @map("company_id")
  company   Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  monthlyValue        Decimal? @db.Decimal(10, 2) @map("monthly_value")
  dueDay              Int?     @map("due_day") // 1 a 28
  billingType         String   @default("UNDEFINED") @map("billing_type") // UNDEFINED (boleto/Pix à escolha) | CREDIT_CARD
  asaasCustomerId     String?  @map("asaas_customer_id")
  asaasSubscriptionId String?  @unique @map("asaas_subscription_id")

  canceledAt         DateTime? @map("canceled_at")
  manualBlockedAt    DateTime? @map("manual_blocked_at")
  accessGrantedUntil DateTime? @db.Date @map("access_granted_until")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  invoices SubscriptionInvoice[]

  @@map("company_subscriptions")
}

model SubscriptionInvoice {
  id             String              @id @default(cuid())
  subscriptionId String              @map("subscription_id")
  subscription   CompanySubscription @relation(fields: [subscriptionId], references: [id], onDelete: Cascade)

  asaasPaymentId String        @unique @map("asaas_payment_id")
  value          Decimal       @db.Decimal(10, 2)
  dueDate        DateTime      @db.Date @map("due_date")
  status         InvoiceStatus @default(PENDING)
  paidAt         DateTime?     @map("paid_at")
  invoiceUrl     String?       @map("invoice_url")

  overdueEmailSentAt DateTime? @map("overdue_email_sent_at")
  finalWarningSentAt DateTime? @map("final_warning_sent_at")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  @@index([subscriptionId, status])
  @@map("subscription_invoices")
}

// Eventos de webhook já processados (o id vem do Asaas) para ignorar reentregas
model AsaasWebhookEvent {
  id         String   @id
  scope      String   // "platform" ou o id da empresa (Fase 2)
  event      String
  receivedAt DateTime @default(now()) @map("received_at")

  @@map("asaas_webhook_events")
}
```

Em `Company`, junto de `whatsappConfig`: `subscription CompanySubscription?`.

- [ ] **Step 2: Acrescentar ao `.env.example`** um bloco "ASAAS (assinatura das empresas)" com: `ASAAS_API_KEY=`, `ASAAS_ENV=sandbox` (ou `production`), `ASAAS_WEBHOOK_TOKEN=`, `ASAAS_MOCK=false`, `BILLING_GRACE_DAYS=7`, `CRON_SECRET=`, cada uma com uma linha de comentário.

- [ ] **Step 3: Aplicar e conferir**

Run: `npx prisma db push --config prisma/prisma.config.ts` e depois `npx prisma generate`
Expected: "Your database is now in sync", sem aviso de perda de dados.

- [ ] **Step 4: Commit** — `feat(billing): schema da assinatura das empresas`

---

### Task 2: Datas, situação e bloqueio (funções puras)

**Files:**
- Create: `src/lib/billing/dates.ts`, `src/lib/billing/state.ts`
- Test: `src/lib/billing/__tests__/dates.test.ts`, `src/lib/billing/__tests__/state.test.ts`

**Interfaces:**
- Produces:

```ts
// dates.ts — todas as datas puras são strings 'YYYY-MM-DD'
export function todayInSaoPaulo(now: Date): string
export function nextDueDate(dueDay: number, today: string): string
export function addDays(date: string, days: number): string
export function graceDays(): number // BILLING_GRACE_DAYS, padrão 7

// state.ts
export type BillingSituation = 'SEM_ASSINATURA' | 'EM_DIA' | 'ATRASADA' | 'BLOQUEADA' | 'CANCELADA'
export interface BillingInput {
  hasSubscription: boolean          // tem asaasSubscriptionId
  canceled: boolean
  manualBlocked: boolean
  accessGrantedUntil: string | null // último dia liberado, inclusive
  oldestOverdueDueDate: string | null // vencimento mais antigo entre faturas OVERDUE
}
export interface BillingState {
  situation: BillingSituation
  blocked: boolean
  blockReason: 'MANUAL' | 'OVERDUE' | null
  blockDate: string | null // primeiro dia bloqueado por atraso, quando há fatura vencida
}
export function billingState(input: BillingInput, today: string, grace: number): BillingState
```

- [ ] **Step 1: Escrever os testes (falhando)**

```ts
// dates.test.ts
it('todayInSaoPaulo usa o dia de São Paulo, não o UTC', () => {
  expect(todayInSaoPaulo(new Date('2026-12-10T02:30:00Z'))).toBe('2026-12-09')
  expect(todayInSaoPaulo(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-10')
})
it('nextDueDate: neste mês se o dia ainda não chegou, senão no próximo', () => {
  expect(nextDueDate(10, '2026-12-09')).toBe('2026-12-10')
  expect(nextDueDate(9, '2026-12-09')).toBe('2027-01-09')
  expect(nextDueDate(5, '2026-12-09')).toBe('2027-01-05')
})
it('addDays atravessa mês e ano', () => {
  expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
})

// state.test.ts — base: { hasSubscription: true, canceled: false, manualBlocked: false, accessGrantedUntil: null, oldestOverdueDueDate: null }
it('sem assinatura nunca bloqueia', () => {
  expect(billingState({ ...base, hasSubscription: false }, '2026-12-20', 7))
    .toEqual({ situation: 'SEM_ASSINATURA', blocked: false, blockReason: null, blockDate: null })
})
it('em dia quando não há fatura vencida', () => {
  expect(billingState(base, '2026-12-20', 7).situation).toBe('EM_DIA')
})
it('atrasada dentro da tolerância: último dia de acesso é vencimento + 7', () => {
  const s = billingState({ ...base, oldestOverdueDueDate: '2026-12-10' }, '2026-12-17', 7)
  expect(s).toEqual({ situation: 'ATRASADA', blocked: false, blockReason: null, blockDate: '2026-12-18' })
})
it('bloqueada no dia seguinte ao fim da tolerância', () => {
  const s = billingState({ ...base, oldestOverdueDueDate: '2026-12-10' }, '2026-12-18', 7)
  expect(s).toEqual({ situation: 'BLOQUEADA', blocked: true, blockReason: 'OVERDUE', blockDate: '2026-12-18' })
})
it('liberação manual válida suspende o bloqueio por atraso (inclusive no próprio dia)', () => {
  const input = { ...base, oldestOverdueDueDate: '2026-12-01', accessGrantedUntil: '2026-12-20' }
  expect(billingState(input, '2026-12-20', 7)).toMatchObject({ situation: 'ATRASADA', blocked: false })
  expect(billingState(input, '2026-12-21', 7)).toMatchObject({ situation: 'BLOQUEADA', blocked: true })
})
it('bloqueio manual vence liberação, pagamento em dia e falta de assinatura', () => {
  for (const extra of [{}, { accessGrantedUntil: '2027-01-01' }, { hasSubscription: false }, { canceled: true }]) {
    expect(billingState({ ...base, manualBlocked: true, ...extra }, '2026-12-20', 7))
      .toMatchObject({ situation: 'BLOQUEADA', blocked: true, blockReason: 'MANUAL' })
  }
})
it('cancelada não bloqueia mesmo com fatura vencida antiga', () => {
  expect(billingState({ ...base, canceled: true, oldestOverdueDueDate: '2026-10-10' }, '2026-12-20', 7))
    .toEqual({ situation: 'CANCELADA', blocked: false, blockReason: null, blockDate: null })
})
```

O caso "duas faturas vencidas, paga só a mais nova" é coberto pela entrada: quem monta `oldestOverdueDueDate` é a Task 5 (`loadBillingState`), que pega o menor vencimento entre as faturas `OVERDUE`.

- [ ] **Step 2: Rodar** `npm test -- src/lib/billing` → FAIL (módulos não existem).

- [ ] **Step 3: Implementar** as funções com as assinaturas acima. Ordem de decisão em `billingState`: bloqueio manual → cancelada → sem assinatura → sem vencida → liberação válida (`accessGrantedUntil >= today`) → compara `today` com `addDays(vencimento, grace + 1)`. `todayInSaoPaulo` usa `Intl.DateTimeFormat` com `timeZone: 'America/Sao_Paulo'`.

- [ ] **Step 4: Rodar** `npm test -- src/lib/billing` → PASS.

- [ ] **Step 5: Commit** — `feat(billing): regras de situação e bloqueio da assinatura`

---

### Task 3: Cliente do Asaas com modo simulado

**Files:**
- Create: `src/lib/asaas/types.ts`, `src/lib/asaas/client.ts`, `src/lib/asaas/mock.ts`
- Test: `src/lib/asaas/__tests__/client.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
export type AsaasBillingType = 'UNDEFINED' | 'BOLETO' | 'PIX' | 'CREDIT_CARD'
export interface AsaasPayment {
  id: string
  customer: string
  subscription?: string | null
  value: number
  dueDate: string            // YYYY-MM-DD
  status: string             // PENDING, RECEIVED, CONFIRMED, OVERDUE, REFUNDED...
  invoiceUrl?: string | null
  paymentDate?: string | null
  externalReference?: string | null
}
export interface AsaasWebhookPayload { id: string; event: string; payment?: AsaasPayment }
export class AsaasError extends Error { status: number; messages: string[] }

// client.ts
export interface AsaasClient {
  createCustomer(input: { name: string; cpfCnpj: string; email?: string; externalReference?: string }): Promise<{ id: string }>
  createSubscription(input: { customer: string; billingType: AsaasBillingType; value: number; nextDueDate: string; description: string; externalReference: string }): Promise<{ id: string }>
  updateSubscriptionValue(id: string, value: number): Promise<void> // envia updatePendingPayments: true
  cancelSubscription(id: string): Promise<void>
  listSubscriptionPayments(id: string): Promise<AsaasPayment[]>
}
export function asaasBaseUrl(env: string | undefined): string
export function createAsaasClient(apiKey: string, env: string | undefined): AsaasClient
export function platformAsaas(): AsaasClient // ASAAS_MOCK=true → mock; senão usa ASAAS_API_KEY e ASAAS_ENV; lança se faltar a chave
```

Endpoints: `POST /customers`, `POST /subscriptions` (com `cycle: 'MONTHLY'`), `PUT /subscriptions/{id}`, `DELETE /subscriptions/{id}`, `GET /subscriptions/{id}/payments`. Cabeçalhos: `access_token: <chave>`, `User-Agent: servico-agora`, `Content-Type: application/json`. Usar `fetch`. Resposta de erro do Asaas traz `{ errors: [{ code, description }] }` → `AsaasError` com as descrições.

- [ ] **Step 1: Testes (falhando)**

```ts
it('asaasBaseUrl: sandbox por padrão, produção só quando pedido', () => {
  expect(asaasBaseUrl(undefined)).toBe('https://api-sandbox.asaas.com/v3')
  expect(asaasBaseUrl('sandbox')).toBe('https://api-sandbox.asaas.com/v3')
  expect(asaasBaseUrl('production')).toBe('https://api.asaas.com/v3')
})
it('manda a chave no cabeçalho access_token e o ciclo mensal', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'sub_1' }), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  const r = await createAsaasClient('chave', 'sandbox').createSubscription({
    customer: 'cus_1', billingType: 'UNDEFINED', value: 199.9, nextDueDate: '2026-12-10', description: 'x', externalReference: 'co1',
  })
  expect(r).toEqual({ id: 'sub_1' })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('https://api-sandbox.asaas.com/v3/subscriptions')
  expect(init.headers.access_token).toBe('chave')
  expect(JSON.parse(init.body)).toMatchObject({ cycle: 'MONTHLY', value: 199.9, nextDueDate: '2026-12-10' })
})
it('erro do Asaas vira AsaasError com as descrições, sem a chave na mensagem', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ errors: [{ code: 'invalid_cpfCnpj', description: 'CNPJ inválido' }] }), { status: 400 })))
  await expect(createAsaasClient('chave-secreta', 'sandbox').createCustomer({ name: 'a', cpfCnpj: '1' }))
    .rejects.toMatchObject({ status: 400, messages: ['CNPJ inválido'] })
})
```

- [ ] **Step 2: Rodar** `npm test -- src/lib/asaas` → FAIL.
- [ ] **Step 3: Implementar** `client.ts` e `types.ts`. Em `mock.ts`, `mockAsaasClient(): AsaasClient` que registra a chamada no console com prefixo `[Asaas:MOCK]`, devolve ids `mock_<timestamp>` e, em `listSubscriptionPayments`, uma cobrança `PENDING` com vencimento em 3 dias e `invoiceUrl` fictícia.
- [ ] **Step 4: Rodar** `npm test -- src/lib/asaas` → PASS.
- [ ] **Step 5: Commit** — `feat(asaas): cliente HTTP com modo simulado`

---

### Task 4: Webhook da plataforma

**Files:**
- Create: `src/lib/billing/webhook.ts`, `src/app/api/webhooks/asaas/platform/route.ts`
- Modify: `src/lib/auth.config.ts` (lista `isPublicRoute`: acrescentar `'/api/webhooks/'` e `'/api/cron/'`)
- Test: `src/lib/billing/__tests__/webhook.test.ts`

**Interfaces:**
- Consumes: `AsaasWebhookPayload`, `AsaasPayment` (Task 3).
- Esta task também cria `src/lib/billing/service.ts` só com `export async function onInvoiceOverdue(invoiceId: string): Promise<void> {}` (corpo vazio); a Task 5 acrescenta o resto do arquivo e a Task 7 preenche o corpo.
- Produces:

```ts
// webhook.ts
export function isValidWebhookToken(received: string | null, expected: string | undefined): boolean // comparação em tempo constante; expected vazio → false
export interface InvoiceChange { status: InvoiceStatus; paidAt: Date | null }
/** null = evento que não muda a fatura. current = situação atual no banco (null se a fatura ainda não existe). */
export function invoiceChange(event: string, payment: AsaasPayment, current: InvoiceStatus | null, now: Date): InvoiceChange | null
```

Mapa: `PAYMENT_CREATED`/`PAYMENT_RESTORED` → `PENDING`; `PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED` → `PAID` (com `paidAt = now`); `PAYMENT_OVERDUE` → `OVERDUE`; `PAYMENT_DELETED` → `CANCELED`; `PAYMENT_REFUNDED` → `REFUNDED`; `PAYMENT_UPDATED` → mantém a situação atual (a rota atualiza valor, vencimento e link). Fatura `PAID` só muda com `PAYMENT_REFUNDED`.

- [ ] **Step 1: Testes (falhando)**

```ts
const p = { id: 'pay_1', customer: 'cus_1', subscription: 'sub_1', value: 100, dueDate: '2026-12-10', status: 'PENDING' }
const now = new Date('2026-12-11T12:00:00Z')
it('pagamento confirma a fatura', () => {
  expect(invoiceChange('PAYMENT_CONFIRMED', p, 'PENDING', now)).toEqual({ status: 'PAID', paidAt: now })
  expect(invoiceChange('PAYMENT_RECEIVED', p, 'OVERDUE', now)).toEqual({ status: 'PAID', paidAt: now })
})
it('evento atrasado não desfaz fatura paga', () => {
  for (const e of ['PAYMENT_OVERDUE', 'PAYMENT_CREATED', 'PAYMENT_RESTORED', 'PAYMENT_DELETED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED'])
    expect(invoiceChange(e, p, 'PAID', now)).toBeNull()
})
it('estorno desfaz fatura paga', () => {
  expect(invoiceChange('PAYMENT_REFUNDED', p, 'PAID', now)).toEqual({ status: 'REFUNDED', paidAt: null })
})
it('vencida e excluída', () => {
  expect(invoiceChange('PAYMENT_OVERDUE', p, 'PENDING', now)).toEqual({ status: 'OVERDUE', paidAt: null })
  expect(invoiceChange('PAYMENT_DELETED', p, 'OVERDUE', now)).toEqual({ status: 'CANCELED', paidAt: null })
})
it('fatura nova nasce com a situação do evento', () => {
  expect(invoiceChange('PAYMENT_CREATED', p, null, now)).toEqual({ status: 'PENDING', paidAt: null })
  expect(invoiceChange('PAYMENT_OVERDUE', p, null, now)).toEqual({ status: 'OVERDUE', paidAt: null })
})
it('evento desconhecido é ignorado', () => {
  expect(invoiceChange('PAYMENT_ANTICIPATED', p, 'PENDING', now)).toBeNull()
})
it('token: igual passa; diferente, vazio ou sem segredo configurado não passa', () => {
  expect(isValidWebhookToken('abc', 'abc')).toBe(true)
  expect(isValidWebhookToken('abd', 'abc')).toBe(false)
  expect(isValidWebhookToken(null, 'abc')).toBe(false)
  expect(isValidWebhookToken('', '')).toBe(false)
  expect(isValidWebhookToken('abc', undefined)).toBe(false)
})
```

- [ ] **Step 2: Rodar** `npm test -- src/lib/billing/__tests__/webhook.test.ts` → FAIL.
- [ ] **Step 3: Implementar `webhook.ts`.**
- [ ] **Step 4: Implementar a rota** `POST /api/webhooks/asaas/platform`:
  1. Token do cabeçalho `asaas-access-token` contra `ASAAS_WEBHOOK_TOKEN`; inválido → 401.
  2. Sem `payment.subscription`, ou assinatura não encontrada por `asaasSubscriptionId` → 200 `{ ignored: true }`.
  3. Numa transação: cria `AsaasWebhookEvent { id: payload.id, scope: 'platform', event }`; violação de chave única → 200 `{ duplicate: true }` sem mais nada. Depois faz upsert da fatura por `asaasPaymentId` aplicando `invoiceChange` e atualizando valor, vencimento e `invoiceUrl`.
  4. Fora da transação: se a fatura passou a `OVERDUE` nesta chamada, `await onInvoiceOverdue(invoice.id)` dentro de `try/catch` (falha de e-mail não derruba o webhook).
  5. Qualquer exceção na transação → 500 (o Asaas reentrega; o evento não ficou registrado).
- [ ] **Step 5: Liberar a rota no middleware** e rodar `npm test` → tudo PASS.
- [ ] **Step 6: Verificar à mão** com o dev server (porta 3001), `ASAAS_WEBHOOK_TOKEN=teste`:

Run: `curl -s -o /dev/null -w "%{http_code}" -X POST localhost:3001/api/webhooks/asaas/platform -H "content-type: application/json" -d "{}"`
Expected: `401`. Com `-H "asaas-access-token: teste"` e corpo `{"id":"evt_1","event":"PAYMENT_CREATED","payment":{"id":"pay_x","customer":"c","subscription":"inexistente","value":1,"dueDate":"2026-12-10","status":"PENDING"}}` → `200`.

Depois da Task 5 existir, repetir aqui com uma assinatura real do modo simulado: enviar duas vezes o mesmo `PAYMENT_OVERDUE` (mesmo `id` de evento) → a segunda resposta traz `{"duplicate":true}` e `overdue_email_sent_at` não muda; enviar `PAYMENT_RECEIVED` e depois um `PAYMENT_OVERDUE` com outro `id` → a fatura continua `PAID`.

- [ ] **Step 7: Commit** — `feat(billing): webhook do Asaas para faturas da assinatura`

---

### Task 5: Serviço de assinatura e API do super admin

**Files:**
- Create: `src/lib/billing/service.ts`, `src/lib/validations/subscription.ts`, `src/app/api/admin/subscriptions/route.ts`, `src/app/api/admin/subscriptions/[companyId]/route.ts`
- Test: `src/lib/billing/__tests__/service.test.ts` (só as partes puras abaixo)

**Interfaces:**
- Consumes: `platformAsaas()`, `nextDueDate`, `todayInSaoPaulo`, `billingState`, `graceDays`.
- Produces:

```ts
// service.ts
export function toBillingInput(sub: { asaasSubscriptionId: string | null; canceledAt: Date | null; manualBlockedAt: Date | null; accessGrantedUntil: Date | null; invoices: { status: InvoiceStatus; dueDate: Date }[] } | null): BillingInput // pura
export async function loadBillingState(companyId: string, now?: Date): Promise<BillingState & { openInvoice: { value: number; dueDate: string; invoiceUrl: string | null } | null }>
export async function createSubscription(companyId: string, input: { monthlyValue: number; dueDay: number; billingType: 'UNDEFINED' | 'CREDIT_CARD' }): Promise<void>
export async function changeSubscriptionValue(companyId: string, monthlyValue: number): Promise<void>
export async function cancelSubscription(companyId: string): Promise<void>
export async function syncInvoices(companyId: string): Promise<void>
export async function setManualBlock(companyId: string, blocked: boolean): Promise<void>
export async function grantAccessUntil(companyId: string, date: string | null): Promise<void>
export async function onInvoiceOverdue(invoiceId: string): Promise<void> // corpo na Task 7
```

Regras:
- `createSubscription`: recusa se já existe assinatura ativa (`asaasSubscriptionId` preenchido e não cancelada). Faz upsert da linha local; se não há `asaasCustomerId`, cria o cliente no Asaas (nome, CNPJ só dígitos, e-mail da `Company`, `externalReference: companyId`) e **grava o id antes** de criar a assinatura; cria a assinatura com `nextDueDate(dueDay, hoje)` e descrição `Assinatura Serviço Agora - <nome da empresa>`; grava `asaasSubscriptionId`, zera `canceledAt`; chama `syncInvoices`. Se a criação da assinatura falhar, a linha fica com cliente e sem assinatura (situação `SEM_ASSINATURA`) e a próxima tentativa reaproveita o cliente.
- `cancelSubscription`: cancela no Asaas, grava `canceledAt`, limpa `asaasSubscriptionId` e marca as faturas locais `PENDING` como `CANCELED`.
- `syncInvoices`: lê as cobranças da assinatura no Asaas e faz upsert por `asaasPaymentId`, usando o mesmo cuidado de não rebaixar fatura `PAID` (status do Asaas `RECEIVED`/`CONFIRMED`/`RECEIVED_IN_CASH` → `PAID`; `OVERDUE` → `OVERDUE`; `REFUNDED` → `REFUNDED`; demais → `PENDING`).
- `setManualBlock` e `grantAccessUntil` funcionam para empresa sem assinatura (criam a linha).
- `loadBillingState`: uma consulta (`findUnique` com faturas `OVERDUE` e `PENDING`); `openInvoice` é a vencida mais antiga ou, sem vencidas, a pendente mais próxima.

Validação (zod): `monthlyValue` > 0 com 2 casas; `dueDay` inteiro de 1 a 28; `billingType` um dos dois valores; data da liberação `YYYY-MM-DD` não anterior a hoje.

Rotas (todas `requireRoles(['SUPER_ADMIN'])`):
- `GET /api/admin/subscriptions?status=&search=` → todas as empresas com `{ companyId, name, cnpj, isActive, monthlyValue, dueDay, situation, blocked, blockReason, blockDate, overdueDays, nextDueDate }`.
- `GET /api/admin/subscriptions/[companyId]` → o mesmo objeto + faturas ordenadas por vencimento decrescente.
- `POST /api/admin/subscriptions/[companyId]` → criar. `AsaasError` → 502 com as mensagens.
- `PATCH /api/admin/subscriptions/[companyId]` com `{ action: 'changeValue' | 'block' | 'unblock' | 'grant' | 'revokeGrant' | 'sync', ... }`.
- `DELETE /api/admin/subscriptions/[companyId]` → cancelar.

- [ ] **Step 1: Testes (falhando)** de `toBillingInput`:

```ts
it('sem linha = sem assinatura', () => {
  expect(toBillingInput(null)).toEqual({ hasSubscription: false, canceled: false, manualBlocked: false, accessGrantedUntil: null, oldestOverdueDueDate: null })
})
it('pega o vencimento mais antigo entre as vencidas e ignora as demais situações', () => {
  const sub = { asaasSubscriptionId: 'sub_1', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [
    { status: 'OVERDUE', dueDate: new Date('2026-12-10') },
    { status: 'OVERDUE', dueDate: new Date('2026-11-10') },
    { status: 'PAID', dueDate: new Date('2026-10-10') },
    { status: 'PENDING', dueDate: new Date('2027-01-10') },
  ] }
  expect(toBillingInput(sub).oldestOverdueDueDate).toBe('2026-11-10')
})
it('paga só a mais nova: a mais antiga continua valendo', () => {
  const sub = { asaasSubscriptionId: 'sub_1', canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [
    { status: 'PAID', dueDate: new Date('2026-12-10') },
    { status: 'OVERDUE', dueDate: new Date('2026-11-10') },
  ] }
  expect(billingState(toBillingInput(sub), '2026-12-20', 7)).toMatchObject({ blocked: true, blockReason: 'OVERDUE' })
})
it('linha só com cliente (criação que falhou no meio) é sem assinatura', () => {
  expect(toBillingInput({ asaasSubscriptionId: null, canceledAt: null, manualBlockedAt: null, accessGrantedUntil: null, invoices: [] }).hasSubscription).toBe(false)
})
```

- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** serviço, validação e rotas. **Step 4: Rodar** `npm test` → PASS.
- [ ] **Step 5: Verificar à mão** com `ASAAS_MOCK=true`, logado como super admin: `POST` cria, `GET` mostra `EM_DIA` e uma fatura pendente; repetir o `POST` responde 409; `PATCH {action:'block'}` → `BLOQUEADA`/`MANUAL`; `unblock` volta; `DELETE` → `CANCELADA`.
- [ ] **Step 6: Commit** — `feat(billing): serviço e API de assinaturas do super admin`

---

### Task 6: Bloqueio de acesso

**Files:**
- Modify: `src/lib/auth-utils.ts` (`requireAuth`)
- Modify: `src/app/api/stores/[id]/route.ts` (hoje não chama nenhum helper de autenticação: passa a usar `requireRoles(['SUPER_ADMIN', 'COMPANY_ADMIN'])` e a conferir que a loja é da empresa do usuário, como `src/app/api/stores/route.ts` faz)
- Create: `src/app/api/billing/status/route.ts`, `src/components/layout/BillingGate.tsx`, `src/app/assinatura-pendente/page.tsx`
- Modify: `src/app/(authenticated)/layout.tsx` (envolver o conteúdo com `BillingGate`)
- Create: `src/hooks/api/use-subscriptions.ts` (aqui só `useBillingStatus`)

**Interfaces:**
- Consumes: `loadBillingState` (Task 5).
- Produces: `GET /api/billing/status` → `{ situation, blocked, blockReason, blockDate, isCompanyAdmin, openInvoice: { value, dueDate, invoiceUrl } | null }`; `openInvoice` só vem para `COMPANY_ADMIN`. `useBillingStatus()` com `refetchInterval` de 5 minutos e refetch ao focar a janela.

Regras:
- `requireAuth()`: depois de obter o usuário, se `role !== 'SUPER_ADMIN'` e há `companyId`, chama `loadBillingState`; se `blocked`, devolve `{ user: null, error: 402 { error: 'Assinatura pendente', code: 'SUBSCRIPTION_BLOCKED' } }`. Como `requireRoles` e os helpers `requireOrderAccess`, `requireClientAccess` e `requireServiceAccess` passam por `requireAuth`, todas as APIs autenticadas herdam o bloqueio.
- `/api/billing/status` usa `getAuthUser()` direto (não pode ser bloqueada). Para `SUPER_ADMIN` ou usuário sem empresa responde `EM_DIA`/`blocked: false`.
- `BillingGate`: se `blocked`, `router.replace('/assinatura-pendente')` e não renderiza os filhos; se `ATRASADA` e `isCompanyAdmin`, mostra acima do conteúdo a faixa "Fatura em atraso. O acesso será bloqueado em DD/MM/AAAA." com o botão "Ver fatura" (abre `invoiceUrl` em nova aba). Enquanto carrega, renderiza os filhos normalmente.
- `/assinatura-pendente` (fora do grupo `(authenticated)`, sem sidebar): título "Acesso suspenso"; para `COMPANY_ADMIN`, valor, vencimento e botão "Pagar fatura"; em bloqueio manual ou para os demais perfis, "Fale com o administrador da sua empresa." / "Entre em contato com o suporte."; botão "Sair". Se o status não está bloqueado, redireciona para `/`.

- [ ] **Step 1: Implementar** `requireAuth`, a rota de status e a correção de `stores/[id]`.
- [ ] **Step 2: Rodar** `npm test` → PASS (os testes existentes de `access.test.ts` simulam `requireAuth`; ajustar o mock se o import novo quebrar).
- [ ] **Step 3: Implementar** `BillingGate`, a página e o hook; ligar no layout.
- [ ] **Step 4: Verificar no navegador** (`ASAAS_MOCK=true`): com uma empresa em bloqueio manual, login de COMPANY_ADMIN cai em `/assinatura-pendente`; `GET /api/orders` responde 402; o link público `/os/<token>` de uma OS dessa empresa abre normal; login de super admin navega normal. Desbloquear → o usuário volta a entrar sem novo login. Para ver a faixa: no banco, pôr uma fatura `OVERDUE` com vencimento de ontem.
- [ ] **Step 5: Commit** — `feat(billing): bloqueio de acesso de empresas inadimplentes`

---

### Task 7: E-mails de aviso e rotina diária

**Files:**
- Create: `src/lib/billing/emails.ts`, `src/app/api/cron/billing-reminders/route.ts`
- Modify: `src/lib/billing/service.ts` (corpo de `onInvoiceOverdue`; nova `sendFinalWarnings`)
- Test: `src/lib/billing/__tests__/emails.test.ts`

**Interfaces:**
- Produces:

```ts
// emails.ts
export function billingRecipients(company: { email: string }, admins: { email: string; isActive: boolean }[]): string[] // sem repetidos, minúsculas, só admins ativos
export function overdueEmail(d: { companyName: string; value: number; dueDate: string; blockDate: string; invoiceUrl: string | null }): { subject: string; html: string }
export function finalWarningEmail(d: /* mesmo */): { subject: string; html: string }
export function needsFinalWarning(blockDate: string, today: string): boolean // faltam 2 dias ou menos, e ainda não bloqueou
// service.ts
export async function sendFinalWarnings(now?: Date): Promise<{ sent: number }>
```

Assuntos fixos: `Fatura em atraso - Serviço Agora` e `Seu acesso será bloqueado em DD/MM - Serviço Agora`. Corpo no visual dos modelos de `src/lib/email.ts`, com valor em reais, vencimento, data do bloqueio em DD/MM/AAAA e botão "Pagar fatura". Envio por `sendEmail` de `@/lib/email`.

- `onInvoiceOverdue`: se `overdueEmailSentAt` é nulo e a assinatura não está cancelada, envia a todos os destinatários e grava `overdueEmailSentAt`.
- `sendFinalWarnings`: faturas `OVERDUE` com `finalWarningSentAt` nulo, de assinaturas não canceladas e sem bloqueio manual, em que `needsFinalWarning(dataDoBloqueio, hoje)`; envia e grava `finalWarningSentAt`. Erro em uma empresa não interrompe as outras.
- Rota `POST /api/cron/billing-reminders`: exige `Authorization: Bearer <CRON_SECRET>` (comparação em tempo constante; segredo vazio → 401); responde `{ sent }`.

- [ ] **Step 1: Testes (falhando)**

```ts
it('destinatários: e-mail da empresa + admins ativos, sem repetir', () => {
  expect(billingRecipients({ email: 'Contato@Loja.com' }, [
    { email: 'contato@loja.com', isActive: true }, { email: 'ana@loja.com', isActive: true }, { email: 'ex@loja.com', isActive: false },
  ])).toEqual(['contato@loja.com', 'ana@loja.com'])
})
it('aviso final: de 2 dias antes até a véspera do bloqueio', () => {
  expect(needsFinalWarning('2026-12-18', '2026-12-15')).toBe(false)
  expect(needsFinalWarning('2026-12-18', '2026-12-16')).toBe(true)
  expect(needsFinalWarning('2026-12-18', '2026-12-17')).toBe(true)
  expect(needsFinalWarning('2026-12-18', '2026-12-18')).toBe(false)
})
it('e-mail de atraso traz valor, datas em formato brasileiro e o link', () => {
  const { subject, html } = overdueEmail({ companyName: 'Bike Sul', value: 199.9, dueDate: '2026-12-10', blockDate: '2026-12-18', invoiceUrl: 'https://asaas.com/i/abc' })
  expect(subject).toBe('Fatura em atraso - Serviço Agora')
  for (const s of ['Bike Sul', 'R$ 199,90', '10/12/2026', '18/12/2026', 'https://asaas.com/i/abc']) expect(html).toContain(s)
})
it('nome da empresa com HTML é escapado', () => {
  expect(overdueEmail({ companyName: '<b>x</b>', value: 1, dueDate: '2026-12-10', blockDate: '2026-12-18', invoiceUrl: null }).html).not.toContain('<b>x</b>')
})
```

- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** `npm test` → PASS.
- [ ] **Step 5: Verificar à mão:** `curl -X POST localhost:3001/api/cron/billing-reminders` → 401; com o cabeçalho correto → `{"sent":0}` (ou 1 com uma fatura vencida há 5 a 6 dias no banco; segunda chamada volta 0).
- [ ] **Step 6: Commit** — `feat(billing): e-mails de atraso e aviso de bloqueio`

---

### Task 8: Tela do super admin

**Files:**
- Create: `src/app/(authenticated)/admin/assinaturas/page.tsx`
- Modify: `src/hooks/api/use-subscriptions.ts` (hooks de lista, detalhe e mutações), `src/hooks/api/index.ts`
- Modify: `src/components/layout/Sidebar.tsx` (item "Assinaturas", `roles: ['SUPER_ADMIN']`, depois de "Empresas")
- Modify: `src/lib/auth.config.ts` (`superAdminRoutes` ganha `'/admin/assinaturas'`)

**Interfaces:**
- Consumes: rotas da Task 5.

Seguir o padrão visual e de componentes de `src/app/(authenticated)/admin/companies/page.tsx` (tabela, busca, paginação, modal).

- Lista: empresa, CNPJ, valor mensal, próximo vencimento, situação (etiqueta colorida: em dia verde, atrasada âmbar, bloqueada vermelha, cancelada e sem assinatura cinza) e dias de atraso. Filtro por situação e busca por nome/CNPJ. Cores legíveis também no modo escuro.
- Clique na linha abre o detalhe em modal:
  - sem assinatura ou cancelada: formulário "Criar assinatura" (valor, dia de vencimento 1–28, forma de cobrança);
  - com assinatura: "Alterar valor", "Cancelar assinatura" (com confirmação), "Sincronizar com o Asaas";
  - sempre: "Bloquear agora" / "Desbloquear" e "Liberar acesso até" (data) / "Remover liberação";
  - histórico de faturas: vencimento, valor, situação, pago em, link "Abrir fatura".
- Erros da API aparecem no modal com a mensagem devolvida.

- [ ] **Step 1: Implementar** hooks, página, item do menu e proteção da rota.
- [ ] **Step 2: Rodar** `npm run lint` e `npm test` → sem erros.
- [ ] **Step 3: Verificar no navegador** (`ASAAS_MOCK=true`): criar assinatura, ver a fatura no histórico, alterar valor, bloquear/desbloquear, liberar até uma data, cancelar; conferir que COMPANY_ADMIN não vê o menu e é redirecionado ao abrir `/admin/assinaturas`. Conferir claro e escuro.
- [ ] **Step 4: Commit** — `feat(billing): tela de assinaturas do super admin`

---

### Task 9: Preparação de produção

**Files:**
- Create: `docs/asaas-assinatura.md`

- [ ] **Step 1: Escrever o guia de ativação** (curto) com o que só o dono do sistema pode fazer:
  1. No Asaas: gerar a chave de API; em Integrações > Webhooks, criar um webhook de cobranças para `https://servicoagora.com.br/api/webhooks/asaas/platform`, com token de autenticação e fila sequencial.
  2. Na VPS: definir `ASAAS_API_KEY`, `ASAAS_ENV=production`, `ASAAS_WEBHOOK_TOKEN`, `BILLING_GRACE_DAYS=7`, `CRON_SECRET` no ambiente do container.
  3. Na VPS: crontab diário às 09:00 (horário de Brasília) chamando `POST /api/cron/billing-reminders` com o cabeçalho de autorização.
  4. Roteiro de teste no sandbox: criar a assinatura de uma empresa de teste, pagar a fatura pelo sandbox e ver a situação mudar; simular vencimento.
  5. O que fazer se um webhook se perder: "Sincronizar com o Asaas" e "Liberar acesso até".
- [ ] **Step 2: Verificação final:** `npm test`, `npm run lint` e, com o dev server parado, `npm run build` → todos sem erro.
- [ ] **Step 3: Commit** — `docs(billing): guia de ativação da assinatura no Asaas`
