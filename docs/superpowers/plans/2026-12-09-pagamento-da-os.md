# Pagamento da OS pelo Asaas da matriz — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O cliente paga a OS finalizada por Pix ou cartão (parcelado) na conta Asaas da própria matriz, pelo link público ou no balcão, e a OS vira `PAID` sozinha pelo webhook; o super admin libera ou bloqueia o gateway de cada matriz na tela Empresas.

**Architecture:** Config 1:1 por `Company` com a chave do Asaas cifrada (AES-256-GCM). Um serviço de cobrança da OS cria/consulta/cancela a cobrança no Asaas da empresa e guarda `OrderPayment`. Um webhook por empresa (`/api/webhooks/asaas/empresa/[companyId]`) concilia e chama a mesma baixa da OS usada pelo botão manual, extraída para uma função compartilhada. Um único componente de bloco "Pagamento" serve o link público e o diálogo da OS da equipe.

**Tech Stack:** Next.js 14 App Router, Prisma 7 + Postgres (`npx prisma db push --config prisma/prisma.config.ts` e `npx prisma generate --config prisma/prisma.config.ts`), NextAuth v5, react-query + axios, zod v4, vitest, Node `crypto`.

**Spec:** `docs/superpowers/specs/2026-12-09-pagamentos-asaas-design.md` (seção "Fase 2 — Pagamento da OS" e "Base comum").

## Global Constraints

- Uma chave do Asaas por matriz (`Company`), vale para todas as lojas dela.
- Só SUPER_ADMIN liga/desliga "Pagamento pelo gateway", na tela Empresas. COMPANY_ADMIN não liga nem desliga.
- Quem cola a chave: COMPANY_ADMIN da empresa ou SUPER_ADMIN, numa tela de Configurações que o COMPANY_ADMIN só usa depois da liberação.
- Ativo = liberado pelo super admin **e** chave válida com webhook registrado. Situações mostradas: desligado, liberado aguardando a chave, ativo.
- Webhook pausado: se o Asaas interromper a fila (falhas seguidas de entrega), a tela Pagamentos e a coluna em Empresas mostram "Webhook pausado no Asaas" com o botão "Reativar"; reativar reabre a fila (o Asaas reenvia o que ficou retido). Webhook apagado no painel da empresa aparece como "Webhook removido no Asaas" e "Reativar" cria outro. O "Sincronizar com o Asaas" da OS continua funcionando nesse meio-tempo.
- Desligar esconde os botões de pagar na hora; cobranças abertas continuam sendo conciliadas pelo webhook.
- Chave de API nunca em texto puro no banco, em log ou devolvida inteira pela API; a leitura devolve só os 4 últimos caracteres.
- Segredos cifrados com AES-256-GCM e chave em `SECRETS_ENCRYPTION_KEY` (chave de API e token do webhook da empresa).
- Webhook aceito só com o token validado (`asaas-access-token`, comparação em tempo constante).
- URL do webhook da empresa: `/api/webhooks/asaas/empresa/[companyId]`, token gerado por nós.
- Bloco "Pagamento" aparece só quando: OS `FINISHED`, `totalAmount > 0`, não é VIP (`isVipOrder`), gateway ativo.
- Lugares: link público `/os/[token]` (a área do cliente `/cliente/os/[id]` já redireciona para ele) e o diálogo da OS em `src/app/(authenticated)/orders/page.tsx`.
- Sem CPF/CNPJ no cliente: pede antes de cobrar e grava em `Client.document`.
- Pix: QR code e copia-e-cola dentro do bloco; a tela consulta a situação a cada poucos segundos e mostra "Pagamento confirmado" sozinha.
- Cartão: parcelas de 1 até o máximo da empresa (padrão 1, até 12), mostrando o valor de cada parcela; cobrança criada já parcelada; página de fatura do Asaas em nova aba. Dados de cartão nunca passam pelo nosso servidor.
- No máximo uma cobrança aberta por OS. Trocar de forma cancela a anterior no Asaas antes de criar a nova. Valor = `totalAmount` atual; se o total mudar com cobrança aberta, ela é cancelada.
- Baixa em `PAYMENT_CONFIRMED` ou `PAYMENT_RECEIVED`: mesma rotina da baixa manual (status `PAID`, `paidAt`, forma de pagamento, recibo por WhatsApp), idempotente.
- `ServiceOrder.paymentMethod`: `MANUAL`, `PIX_ONLINE`, `CARTAO_ONLINE`.
- OS paga à mão com cobrança aberta → a cobrança é cancelada no Asaas.
- Pagamento de cobrança já cancelada com OS ainda `FINISHED` → baixa normal, com alerta se o valor pago ≠ `totalAmount` atual. OS já paga → nada muda na OS; pagamento registrado "em duplicidade" com alerta para estornar no painel do Asaas.
- Estorno/chargeback não reabre a OS; fica no `OrderPayment` e vira alerta na OS.
- Fora do escopo: split, subcontas, boleto na OS, pagamento parcial, estorno pelo sistema, nota fiscal.
- Textos da interface em português do Brasil. Não commitar `.claude/`, `scripts/`, `*.pcap`. Não rodar `npm run build` com o dev server ligado.

## Review Focus

1. Cliente paga um Pix antigo depois que a OS mudou de valor (cobrança já cancelada por nós) → a OS é baixada e a equipe vê o alerta de valor diferente (teste na Task 8).
2. Webhook repetido, ou as várias parcelas de um cartão parcelado chegando como `PAYMENT_CONFIRMED` → a OS é baixada uma vez só, sem recibo duplicado (Task 8).
3. Dois cliques em "Gerar Pix" no link público → uma única cobrança aberta (Task 7).
4. Super admin desliga o gateway com cobrança aberta → o pagamento que chega ainda baixa a OS (Task 8).
5. Webhook pausado no Asaas há dias → a equipe vê o aviso sem precisar abrir o painel do Asaas, e "Reativar" volta a fila (Tasks 4 e 5).
6. CPF inválido digitado no link público → mensagem clara, nenhuma chamada ao Asaas, nada gravado em `Client.document` (Task 7).

---

### Task 1: Segredos cifrados e documento (CPF/CNPJ)

**Files:**
- Create: `src/lib/crypto/secrets.ts`, `src/lib/validations/document.ts`
- Test: `src/lib/crypto/__tests__/secrets.test.ts`, `src/lib/validations/__tests__/document.test.ts`
- Modify: `.env.example` (adicionar `SECRETS_ENCRYPTION_KEY=` com o comentário "32 bytes em base64: openssl rand -base64 32" e `ASAAS_WEBHOOK_BASE_URL=` com "URL pública para o webhook das empresas; vazio usa AUTH_URL")

**Interfaces:**
- Produces: `encryptSecret(plain: string): string` (formato `v1:<iv b64>:<tag b64>:<dados b64>`), `decryptSecret(stored: string): string`, `secretLast4(plain: string): string`; erro claro `SECRETS_ENCRYPTION_KEY ausente ou inválida` se a variável não decodifica para 32 bytes.
- Produces: `onlyDigits(s: string): string`, `isValidCpfCnpj(value: string): boolean` (11 dígitos = CPF com dígitos verificadores; 14 = CNPJ com dígitos verificadores; sequências repetidas inválidas).

- [ ] **Step 1: Testes que falham**

```ts
// secrets.test.ts (beforeEach: process.env.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64'))
it('cifra e decifra; dois cifrados do mesmo texto diferem', () => {
  const a = encryptSecret('$aact_abc'), b = encryptSecret('$aact_abc')
  expect(a).not.toBe(b); expect(a.startsWith('v1:')).toBe(true); expect(a).not.toContain('aact')
  expect(decryptSecret(a)).toBe('$aact_abc')
})
it('dado adulterado não decifra', () => { const a = encryptSecret('x'); expect(() => decryptSecret(a.slice(0, -2) + 'AA')).toThrow() })
it('sem chave válida, erro claro', () => { process.env.SECRETS_ENCRYPTION_KEY = 'curta'; expect(() => encryptSecret('x')).toThrow(/SECRETS_ENCRYPTION_KEY/) })
it('secretLast4', () => expect(secretLast4('abcdef123')).toBe('f123'))
// document.test.ts
it('CPF e CNPJ válidos e inválidos', () => {
  expect(isValidCpfCnpj('529.982.247-25')).toBe(true)
  expect(isValidCpfCnpj('52998224724')).toBe(false)
  expect(isValidCpfCnpj('111.111.111-11')).toBe(false)
  expect(isValidCpfCnpj('11.222.333/0001-81')).toBe(true)
  expect(isValidCpfCnpj('11222333000180')).toBe(false)
  expect(isValidCpfCnpj('123')).toBe(false)
})
```

- [ ] **Step 2:** `npx vitest run src/lib/crypto src/lib/validations/__tests__/document.test.ts` → FAIL (módulos não existem).
- [ ] **Step 3:** Implementar com `crypto.createCipheriv('aes-256-gcm', key, iv12)`.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(pagamentos): segredos cifrados (AES-256-GCM) e validação de CPF/CNPJ`.

### Task 2: Banco — config do gateway, pagamentos da OS, forma de pagamento

**Files:**
- Modify: `prisma/schema.prisma`

**Interfaces:**
- Produces (Prisma):
  - `enum OrderPaymentMethod { PIX CREDIT_CARD }`
  - `enum OrderPaymentStatus { PENDING PAID CANCELED REFUNDED DUPLICATE }`
  - `enum ServiceOrderPaymentMethod { MANUAL PIX_ONLINE CARTAO_ONLINE }`
  - `model PaymentGatewayConfig` (`@@map("payment_gateway_configs")`): `id`, `companyId String @unique` (relação `Company.paymentGateway`, `onDelete: Cascade`), `enabled Boolean @default(false)` (liberado pelo super admin), `apiKeyEncrypted String?`, `apiKeyLast4 String?`, `webhookTokenEncrypted String?`, `asaasWebhookId String?`, `maxInstallments Int @default(1)`, `connectedAt DateTime?`, `webhookState String?` (`OK`, `PAUSADO`, `REMOVIDO`; último resultado da checagem), `webhookCheckedAt DateTime?`, `createdAt`, `updatedAt`.
  - `model OrderPayment` (`@@map("order_payments")`): `id`, `orderId` (relação `ServiceOrder.payments`, Cascade), `companyId String`, `method OrderPaymentMethod`, `installmentCount Int @default(1)`, `value Decimal @db.Decimal(10,2)`, `status OrderPaymentStatus @default(PENDING)`, `asaasPaymentId String? @unique` (1ª parcela ou cobrança única), `asaasInstallmentId String? @unique`, `openForOrderId String? @unique` (= `orderId` enquanto `PENDING`, `null` depois — garante uma cobrança aberta por OS), `invoiceUrl String?`, `pixPayload String? @db.Text`, `pixImage String? @db.Text`, `pixExpiresAt DateTime?`, `paidValue Decimal? @db.Decimal(10,2)`, `paidAt DateTime?`, `alert String?` (`VALOR_DIFERENTE`, `DUPLICIDADE`, `ESTORNO`), `createdAt`, `updatedAt`; `@@index([orderId])`.
  - `ServiceOrder.paymentMethod ServiceOrderPaymentMethod?`; `Client.asaasCustomerId String?` (cliente é de uma loja → de uma empresa).
  - Colunas em snake_case com `@map`, como o resto do schema.

- [ ] **Step 1:** Editar o schema.
- [ ] **Step 2:** `npx prisma validate --config prisma/prisma.config.ts` → "is valid".
- [ ] **Step 3:** `npx prisma db push --config prisma/prisma.config.ts` e `npx prisma generate --config prisma/prisma.config.ts` → sem erro. Reiniciar o dev server (o cliente Prisma antigo fica em cache).
- [ ] **Step 4:** `npx tsc --noEmit` → sem erros novos.
- [ ] **Step 5:** Commit `feat(pagamentos): tabelas do gateway da empresa e dos pagamentos da OS`.

### Task 3: Cliente do Asaas — cobranças avulsas, Pix, parcelamento e webhook

**Files:**
- Modify: `src/lib/asaas/client.ts`, `src/lib/asaas/types.ts`, `src/lib/asaas/mock.ts`
- Test: `src/lib/asaas/__tests__/client.test.ts`

**Interfaces:**
- Produces em `AsaasClient`:
  - `createPayment(input: { customer: string; billingType: 'PIX' | 'CREDIT_CARD'; dueDate: string; description: string; externalReference: string; value?: number; installmentCount?: number; totalValue?: number }): Promise<{ id: string; installment: string | null; invoiceUrl: string | null }>` — com `installmentCount > 1` manda `installmentCount` + `totalValue` e não manda `value`.
  - `getPixQrCode(paymentId: string): Promise<{ encodedImage: string; payload: string; expirationDate: string }>`
  - `getPayment(paymentId: string): Promise<AsaasPayment>`
  - `cancelPayment(paymentId: string): Promise<void>` (`DELETE /payments/{id}`)
  - `cancelInstallment(installmentId: string): Promise<void>` (`DELETE /installments/{id}`)
  - `checkAccess(): Promise<void>` (`GET /customers?limit=1`; 401 vira `AsaasError(401, ['Chave do Asaas inválida'])`)
  - `createWebhook(input: { url: string; email: string; authToken: string }): Promise<{ id: string }>` — corpo fixo: `name: 'Serviço Agora - pagamento da OS'`, `enabled: true`, `interrupted: false`, `apiVersion: 3`, `sendType: 'SEQUENTIALLY'`, `events: ['PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_DELETED','PAYMENT_RESTORED','PAYMENT_REFUNDED','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE']`.
  - `deleteWebhook(id: string): Promise<void>`
  - `getWebhook(id: string): Promise<{ enabled: boolean; interrupted: boolean } | null>` (`GET /webhooks/{id}`; 404 → `null`)
  - `reactivateWebhook(id: string): Promise<void>` — `PUT /webhooks/{id}` com `{ enabled: true, interrupted: false }` e depois `POST /webhooks/{id}/removeBackoff` (erro do `removeBackoff` só logado: ele tem limite de chamadas e só vale se houver penalização)
- `AsaasPayment` ganha `installment?: string | null`, `billingType?: string`.
- Mock: guarda cobranças em memória; `getPixQrCode` devolve imagem base64 de 1px e payload fixo `00020126...MOCK`.

- [ ] **Step 1: Testes que falham** (mesmo padrão de `vi.stubGlobal('fetch', ...)` do arquivo):
  - `createPayment` Pix: URL `/payments`, corpo com `billingType: 'PIX'`, `value: 105.9`, sem `installmentCount`.
  - `createPayment` cartão 3x: corpo com `installmentCount: 3`, `totalValue: 300`, sem `value`; resposta `{ id: 'pay_1', installment: 'ins_1', invoiceUrl: 'u' }` → retorno igual.
  - `cancelInstallment('ins_1')` → `DELETE .../installments/ins_1`.
  - `checkAccess` com 401 → `AsaasError` com mensagem `Chave do Asaas inválida`.
  - `createWebhook` manda `authToken`, `apiVersion: 3` e os 10 eventos listados.
  - `getWebhook` com 404 → `null`; com `{ interrupted: true, enabled: true }` → devolve igual.
  - `reactivateWebhook('wh_1')` → `PUT .../webhooks/wh_1` com `interrupted: false`, depois `POST .../webhooks/wh_1/removeBackoff`; `removeBackoff` com 400 não rejeita.
- [ ] **Step 2:** `npx vitest run src/lib/asaas` → FAIL.
- [ ] **Step 3:** Implementar no cliente e no mock.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(asaas): cobrança avulsa, Pix, parcelamento e webhook pela API`.

### Task 4: Gateway da empresa — situação, liberação e conexão da chave

**Files:**
- Create: `src/lib/payments/gateway.ts`
- Test: `src/lib/payments/__tests__/gateway.test.ts`

**Interfaces:**
- Consumes: Task 1 (`encryptSecret`, `decryptSecret`, `secretLast4`), Task 3 (`createAsaasClient`, `checkAccess`, `createWebhook`, `deleteWebhook`, `mockAsaasClient`).
- Produces:
  - `type GatewayStatus = 'DESLIGADO' | 'AGUARDANDO_CHAVE' | 'ATIVO'`
  - `gatewayStatus(cfg: { enabled: boolean; apiKeyEncrypted: string | null; asaasWebhookId: string | null } | null): GatewayStatus` (pura)
  - `GATEWAY_STATUS_LABELS: Record<GatewayStatus, string>` = `{ DESLIGADO: 'Desligado', AGUARDANDO_CHAVE: 'Liberado, aguardando a chave', ATIVO: 'Ativo' }`
  - `setGatewayEnabled(companyId: string, enabled: boolean): Promise<GatewayStatus>` (upsert; não apaga chave)
  - `connectGatewayKey(companyId: string, input: { apiKey?: string; maxInstallments: number }): Promise<GatewayView>` — erro `GatewayNotEnabledError` se não liberado. Com `apiKey`: `checkAccess`; gera token `randomBytes(32).toString('hex')`; cria webhook com URL `${ASAAS_WEBHOOK_BASE_URL || AUTH_URL}/api/webhooks/asaas/empresa/${companyId}` e e-mail da `Company`; só depois grava cifrado (chave, token, id do webhook, `connectedAt`); se havia webhook anterior, tenta `deleteWebhook` (falha só é logada). Sem `apiKey`: só atualiza `maxInstallments` (inteiro 1..12).
  - `disconnectGatewayKey(companyId: string): Promise<GatewayView>` — tenta `deleteWebhook`, limpa chave/token/webhook.
  - `type GatewayView = { status: GatewayStatus; enabled: boolean; apiKeyLast4: string | null; maxInstallments: number; connectedAt: string | null }` — nunca carrega a chave.
  - `companyAsaasClient(companyId: string): Promise<AsaasClient | null>` — `ASAAS_MOCK=true` devolve o mock; sem chave → `null`; ambiente = `ASAAS_ENV`.
  - `companyWebhookToken(companyId: string): Promise<string | null>` (decifrado).
  - `type WebhookState = 'OK' | 'PAUSADO' | 'REMOVIDO'`; `GatewayView` ganha `webhookState: WebhookState | null` e `webhookCheckedAt: string | null`; `WEBHOOK_STATE_LABELS` = `{ OK: 'Webhook funcionando', PAUSADO: 'Webhook pausado no Asaas', REMOVIDO: 'Webhook removido no Asaas' }`.
  - `webhookStateFrom(w: { enabled: boolean; interrupted: boolean } | null): WebhookState` (pura: `null` → `REMOVIDO`; `interrupted` ou `!enabled` → `PAUSADO`; senão `OK`).
  - `checkGatewayWebhook(companyId: string): Promise<GatewayView>` — só para empresa com chave; chama `getWebhook`, grava `webhookState` e `webhookCheckedAt`; erro de rede não muda o estado gravado.
  - `reactivateGatewayWebhook(companyId: string): Promise<GatewayView>` — `PAUSADO` → `reactivateWebhook`; `REMOVIDO` → cria webhook novo com token novo (mesma rotina da conexão) e grava; depois checa de novo.
  - `checkAllGatewayWebhooks(): Promise<{ checked: number; paused: number }>` — percorre as empresas com chave (em sequência, erro de uma não para as outras).

- [ ] **Step 1: Testes que falham** (prisma e cliente Asaas mockados com `vi.mock`):
  - `gatewayStatus(null)` → `DESLIGADO`; `{enabled:true, apiKeyEncrypted:null}` → `AGUARDANDO_CHAVE`; liberado com chave e webhook → `ATIVO`; chave sem `enabled` → `DESLIGADO`.
  - `connectGatewayKey` com empresa não liberada → rejeita `GatewayNotEnabledError` e não chama o Asaas.
  - Chave inválida (`checkAccess` rejeita 401) → rejeita e não grava nada (`upsert`/`update` não chamado).
  - Sucesso: `createWebhook` recebe a URL `https://app.test/api/webhooks/asaas/empresa/co1` (com `ASAAS_WEBHOOK_BASE_URL=https://app.test`); o dado gravado tem `apiKeyEncrypted` que não contém a chave e `apiKeyLast4` = 4 últimos; o retorno não tem a chave em nenhum campo (`JSON.stringify(view)` não contém a chave).
  - `maxInstallments: 13` → rejeita.
  - `webhookStateFrom(null)` → `REMOVIDO`; `{enabled:true, interrupted:true}` → `PAUSADO`; `{enabled:true, interrupted:false}` → `OK`.
  - `reactivateGatewayWebhook` com estado `PAUSADO` chama `reactivateWebhook` e não `createWebhook`; com `REMOVIDO` chama `createWebhook` e grava token novo cifrado.
  - `checkAllGatewayWebhooks` com 2 empresas, a 1ª com erro de rede → a 2ª ainda é checada.
- [ ] **Step 2:** `npx vitest run src/lib/payments/__tests__/gateway.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(pagamentos): liberação do gateway e conexão da chave do Asaas da empresa`.

### Task 5: Super admin liga/desliga na tela Empresas; tela de Configurações da chave

**Files:**
- Create: `src/app/api/admin/companies/[id]/gateway/route.ts` (PATCH, só SUPER_ADMIN, corpo `{ enabled: boolean }`, devolve `{ status }`)
- Create: `src/app/api/payments/gateway/route.ts` (GET/PUT/DELETE; SUPER_ADMIN e COMPANY_ADMIN; empresa = a do usuário, ou `?companyId=` para SUPER_ADMIN; PUT corpo `{ apiKey?: string; maxInstallments: number }`; 403 `Pagamento pelo gateway não liberado para esta empresa` quando não liberado; erros do Asaas → 400 com a mensagem)
- Create: `src/app/(authenticated)/admin/pagamentos/page.tsx`, `src/hooks/api/use-payment-gateway.ts` (exportado em `src/hooks/api/index.ts`)
- Create: `src/app/api/payments/gateway/webhook/route.ts` (POST `{ action: 'check' | 'reactivate' }`, mesmas regras de acesso da rota da chave)
- Modify: `src/app/api/cron/billing-reminders/route.ts` (no fim da rotina diária, chama `checkAllGatewayWebhooks()`; erro só logado, não derruba os lembretes)
- Modify: `src/app/api/companies/route.ts` (no ramo SUPER_ADMIN, incluir `paymentGateway` e devolver `gateway: { status: GatewayStatus; webhookState: WebhookState | null }` em cada empresa; a lista usa o estado gravado, sem chamar o Asaas), `src/hooks/api/use-companies.ts` (tipo), `src/app/(authenticated)/admin/companies/page.tsx` (coluna "Pagamento da OS" e faixa no cartão mobile: rótulo da situação + interruptor liga/desliga que chama o PATCH e invalida `['companies']`; com `webhookState` `PAUSADO`/`REMOVIDO`, aviso em vermelho com o rótulo e botão "Reativar"), `src/components/layout/Sidebar.tsx` (item "Pagamentos" em Administração, `href: '/admin/pagamentos'`, roles SUPER_ADMIN e COMPANY_ADMIN, ícone `CreditCard`), `src/lib/auth.config.ts` (rota acessível a SUPER_ADMIN e COMPANY_ADMIN)
- Test: `src/app/api/payments/gateway/__tests__/route.test.ts`

**Interfaces:**
- Consumes: Task 4 (`setGatewayEnabled`, `connectGatewayKey`, `disconnectGatewayKey`, `gatewayStatus`, `GATEWAY_STATUS_LABELS`, `GatewayView`).
- Tela `/admin/pagamentos`: situação; se não liberado, só o texto "O pagamento pelo gateway ainda não foi liberado para a sua empresa. Fale com o suporte."; se liberado: campo da chave (tipo senha; mostra "Chave salva terminando em ••••1234" quando há), "Máximo de parcelas no cartão" (1 a 12), botões "Salvar" e "Remover chave". Ao abrir, chama a checagem do webhook; mostra o rótulo do estado e a hora da checagem; com `PAUSADO`/`REMOVIDO`, aviso em vermelho "Os pagamentos não estão chegando sozinhos. Reative o webhook; enquanto isso, use Sincronizar na OS." e botão "Reativar". SUPER_ADMIN escolhe a empresa num seletor, como a tela de WhatsApp.

- [ ] **Step 1: Testes que falham** (rota com `requireRoles` e serviço mockados):
  - COMPANY_ADMIN com `?companyId=` de outra empresa → usa a própria empresa (ignora o parâmetro).
  - GET devolve `apiKeyLast4` e nenhum campo com a chave.
  - PUT com empresa não liberada → 403 com a mensagem acima.
  - PATCH `/api/admin/companies/[id]/gateway` por COMPANY_ADMIN → 403.
  - POST `/api/payments/gateway/webhook` `{ action: 'reactivate' }` chama `reactivateGatewayWebhook` da empresa do usuário; ação desconhecida → 400.
- [ ] **Step 2:** `npx vitest run src/app/api/payments` → FAIL.
- [ ] **Step 3:** Implementar rotas, hook, tela, coluna e menu.
- [ ] **Step 4:** Mesmo comando → PASS; `npx tsc --noEmit` e `npm run lint` limpos.
- [ ] **Step 5:** No navegador (dev server da 3001): ligar o gateway de uma empresa na tela Empresas → "Liberado, aguardando a chave"; em Pagamentos, colar a chave do sandbox → "Ativo" (precisa de URL pública: `ASAAS_WEBHOOK_BASE_URL` com o endereço do ngrok). Desativar a fila desse webhook no painel do sandbox → reabrir Pagamentos mostra "Webhook pausado no Asaas"; "Reativar" volta para "Webhook funcionando".
- [ ] **Step 6:** Commit `feat(pagamentos): super admin libera o gateway em Empresas; tela da chave do Asaas`.

### Task 6: Baixa da OS compartilhada (manual e pelo gateway)

**Files:**
- Create: `src/lib/orders/mark-paid.ts`
- Modify: `src/app/api/orders/[id]/route.ts` (o ramo `status === 'PAID'` passa a usar a função; baixa manual grava `paymentMethod: 'MANUAL'`)
- Test: `src/lib/orders/__tests__/mark-paid.test.ts`

**Interfaces:**
- Produces: `markOrderPaid(orderId: string, opts: { method: ServiceOrderPaymentMethod; now?: Date }): Promise<{ changed: boolean }>` — dentro de transação: se a OS já está `PAID`, devolve `{ changed: false }` sem efeitos; senão grava `status: 'PAID'`, `paidAt`, `statusChangedAt`, `paymentMethod`, `finishedAt` se faltava, roda a mesma sincronização de manutenção que o PATCH roda ao concluir (só quando a OS não estava `FINISHED`/`PAID`); depois da transação manda o recibo por WhatsApp (`sendOrderPaidWhatsApp`, erro só logado). A troca de status usa `updateMany({ where: { id, status: { not: 'PAID' } } })` para ser idempotente sob concorrência.

- [ ] **Step 1: Testes que falham** (prisma e WhatsApp mockados):
  - OS `FINISHED` → `changed: true`, `paymentMethod: 'PIX_ONLINE'` gravado, WhatsApp chamado 1 vez.
  - OS já `PAID` → `changed: false`, WhatsApp não chamado.
  - `updateMany` devolvendo `count: 0` (outra baixa ganhou a corrida) → `changed: false`, WhatsApp não chamado.
- [ ] **Step 2:** `npx vitest run src/lib/orders/__tests__/mark-paid.test.ts` → FAIL.
- [ ] **Step 3:** Implementar e trocar o PATCH para usar a função.
- [ ] **Step 4:** `npx vitest run src/lib/orders src/app/api/orders` → PASS (testes atuais do PATCH continuam passando).
- [ ] **Step 5:** Commit `refactor(os): baixa da OS em função compartilhada, com forma de pagamento`.

### Task 7: Cobrança da OS — criar, consultar, cancelar

**Files:**
- Create: `src/lib/payments/order-charge.ts`
- Modify: `src/app/api/orders/[id]/route.ts` (depois de uma baixa manual que mudou a OS, chama `cancelOpenCharge(id)`)
- Test: `src/lib/payments/__tests__/order-charge.test.ts`

**Interfaces:**
- Consumes: Task 1 (`isValidCpfCnpj`, `onlyDigits`), Task 3, Task 4 (`companyAsaasClient`, `gatewayStatus`), Task 2.
- Produces:
  - `type ChargeView = { id: string; method: 'PIX' | 'CREDIT_CARD'; status: OrderPaymentStatus; value: number; installmentCount: number; installmentValue: number; invoiceUrl: string | null; pixPayload: string | null; pixImage: string | null; pixExpiresAt: string | null; paidAt: string | null }`
  - `type PaymentBlockState = { available: boolean; reason: 'NAO_FINALIZADA' | 'SEM_VALOR' | 'VIP' | 'GATEWAY_INATIVO' | 'PAGA' | null; total: number; maxInstallments: number; needsDocument: boolean; charge: ChargeView | null; paid: { paidAt: string; method: ServiceOrderPaymentMethod | null } | null; alerts: string[] }`
  - `paymentBlockState(orderId: string): Promise<PaymentBlockState>` — se há cobrança aberta com valor ≠ `totalAmount` atual, cancela (Asaas + `CANCELED`, `openForOrderId: null`) e devolve `charge: null`. `alerts` só é exposto pelas rotas da equipe.
  - `createOrderCharge(orderId: string, input: { method: 'PIX' | 'CREDIT_CARD'; installments?: number; document?: string }): Promise<ChargeView>` — erros `ChargeError(code, message)`: `INDISPONIVEL` (bloco não disponível), `DOCUMENTO_INVALIDO` ("CPF ou CNPJ inválido"), `PARCELAS_INVALIDAS`. Regras: se já há cobrança aberta com mesma forma e parcelas, devolve ela; se aberta com outra forma/parcelas, cancela antes; documento válido é gravado em `Client.document` só se estava vazio; cliente Asaas criado uma vez e guardado em `Client.asaasCustomerId`; `dueDate` = hoje (America/Sao_Paulo) + 3 dias; `externalReference` = id da OS; descrição `OS Nº <orderNumber> - <nome da loja>`; Pix busca o QR e grava payload/imagem/validade; cartão com parcelas > 1 usa `totalValue`; `openForOrderId = orderId` (violação do único → busca e devolve a cobrança aberta que ganhou).
  - `cancelOpenCharge(orderId: string): Promise<void>` — cancela no Asaas (`cancelInstallment` se tem `asaasInstallmentId`, senão `cancelPayment`), marca `CANCELED` e limpa `openForOrderId`; erro do Asaas só logado.
  - `syncOrderCharge(orderId: string): Promise<PaymentBlockState>` — consulta `getPayment` da cobrança aberta e, se paga no Asaas, aplica a mesma conciliação da Task 8.
  - `installmentValue(total: number, count: number): number` (pura, arredonda para baixo em centavos; a diferença fica na última parcela, como o Asaas).

- [ ] **Step 1: Testes que falham** (prisma e cliente Asaas mockados):
  - OS `IN_PROGRESS` → `paymentBlockState().available === false`, `reason: 'NAO_FINALIZADA'`; VIP → `VIP`; total 0 → `SEM_VALOR`; gateway `AGUARDANDO_CHAVE` → `GATEWAY_INATIVO`.
  - Cliente sem documento → `needsDocument: true`; `createOrderCharge` sem `document` → `ChargeError('DOCUMENTO_INVALIDO')`.
  - `document: '111.111.111-11'` → `DOCUMENTO_INVALIDO`, nenhuma chamada ao cliente Asaas, `client.update` não chamado.
  - Pix com documento válido: cria cliente Asaas uma vez, cria cobrança `PIX` com `value` = total, grava `pixPayload` e `openForOrderId`; segunda chamada igual devolve a mesma cobrança sem chamar `createPayment` de novo.
  - Criação concorrente: `orderPayment.create` rejeita com P2002 (único `openForOrderId`) → a função devolve a cobrança aberta existente e cancela no Asaas a que acabou de criar.
  - Trocar Pix → cartão 3x: `cancelPayment` chamado antes de `createPayment` com `installmentCount: 3`, `totalValue`.
  - `installments: 5` com `maxInstallments: 3` → `PARCELAS_INVALIDAS`.
  - Total mudou (cobrança de 80, OS agora 105,90) → `paymentBlockState` cancela e devolve `charge: null`.
  - `installmentValue(100, 3)` → `33.33`.
  - Baixa manual pelo PATCH com cobrança aberta → `cancelOpenCharge` chamado (teste em `src/app/api/orders/[id]/__tests__`).
- [ ] **Step 2:** `npx vitest run src/lib/payments/__tests__/order-charge.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(pagamentos): cobrança da OS por Pix ou cartão parcelado`.

### Task 8: Webhook da empresa e conciliação

**Files:**
- Create: `src/app/api/webhooks/asaas/empresa/[companyId]/route.ts`, `src/lib/payments/reconcile.ts`
- Test: `src/lib/payments/__tests__/reconcile.test.ts`, `src/app/api/webhooks/asaas/empresa/__tests__/route.test.ts`

**Interfaces:**
- Consumes: Task 4 (`companyWebhookToken`), Task 6 (`markOrderPaid`), `isValidWebhookToken` de `src/lib/billing/webhook.ts`, Task 2.
- Produces:
  - `type PaymentDecision = { status: OrderPaymentStatus; alert: 'VALOR_DIFERENTE' | 'DUPLICIDADE' | 'ESTORNO' | null; markPaid: boolean } | null` (null = não muda nada)
  - `orderPaymentDecision(event: string, payment: { status: OrderPaymentStatus; value: number }, order: { status: OrderStatus; totalAmount: number; paidByOther: boolean }, paidValue: number): PaymentDecision` (pura). Regras: `PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED` com pagamento já `PAID` → null; OS já `PAID` por outro meio (`paidByOther`) → `DUPLICATE` + `DUPLICIDADE`, sem baixa; OS `FINISHED` → `PAID`, baixa, alerta `VALOR_DIFERENTE` se `paidValue` ≠ `totalAmount`; `PAYMENT_REFUNDED`/`PAYMENT_CHARGEBACK_REQUESTED`/`PAYMENT_CHARGEBACK_DISPUTE` → `REFUNDED` + `ESTORNO`, sem mexer na OS; `PAYMENT_DELETED` em `PENDING` → `CANCELED`; demais → null.
  - `reconcileOrderPayment(companyId: string, event: string, payment: AsaasPayment): Promise<'ignorado' | 'ok'>` — acha o `OrderPayment` por `asaasPaymentId` ou por `payment.installment` = `asaasInstallmentId` (cada parcela de cartão é uma cobrança; qualquer parcela confirmada baixa a OS uma vez); confere `companyId`; aplica a decisão (limpa `openForOrderId` quando sai de `PENDING`; grava `paidValue` = `payment.value × installmentCount` para parcelado, ou `payment.value`); chama `markOrderPaid(orderId, { method: PIX ? 'PIX_ONLINE' : 'CARTAO_ONLINE' })` quando `markPaid`.
  - Rota: valida o token da empresa (401 sem token, token errado, ou empresa sem token); dedup em `AsaasWebhookEvent` com `id = \`${companyId}:${payload.id}\`` e `scope = companyId`; payload sem `payment` → `{ ignored: true }`; erro → 500 (o Asaas reenvia). Não confere se o gateway está ligado (cobranças abertas continuam sendo conciliadas).

- [ ] **Step 1: Testes que falham**:
  - `orderPaymentDecision('PAYMENT_CONFIRMED', {status:'PENDING', value:80}, {status:'FINISHED', totalAmount:80, paidByOther:false}, 80)` → `{ status:'PAID', alert:null, markPaid:true }`.
  - Cobrança já `CANCELED`, OS `FINISHED` com total 105,90, pago 80 → `{ status:'PAID', alert:'VALOR_DIFERENTE', markPaid:true }`.
  - OS já paga à mão → `{ status:'DUPLICATE', alert:'DUPLICIDADE', markPaid:false }`.
  - Pagamento já `PAID` + `PAYMENT_RECEIVED` (cartão: confirmado e depois recebido) → `null`.
  - `PAYMENT_REFUNDED` em `PAID` → `{ status:'REFUNDED', alert:'ESTORNO', markPaid:false }`.
  - Rota: sem cabeçalho → 401; token de outra empresa → 401; mesmo evento duas vezes → `markOrderPaid` chamado uma vez; parcelas 1 e 2 de um cartão 3x confirmadas → `markOrderPaid` chamado uma vez; gateway desligado (`enabled: false`) com cobrança aberta → ainda concilia e baixa.
- [ ] **Step 2:** `npx vitest run src/lib/payments/__tests__/reconcile.test.ts src/app/api/webhooks` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mesmo comando → PASS; `npx vitest run src/app/api/webhooks/asaas` também passa o webhook da plataforma.
- [ ] **Step 5:** Commit `feat(pagamentos): webhook da empresa baixa a OS paga pelo Asaas`.

### Task 9: Rotas do bloco "Pagamento" (equipe e link público)

**Files:**
- Create: `src/app/api/orders/[id]/payment/route.ts` (GET estado com `alerts`; POST `{ method, installments?, document? }`; DELETE cancela; equipe da empresa da OS, mesmo controle de acesso de `src/lib/orders/access.ts`), `src/app/api/orders/[id]/payment/sync/route.ts` (POST → `syncOrderCharge`)
- Create: `src/app/api/public/os/[token]/payment/route.ts` (GET estado sem `alerts`; POST igual ao da equipe; token validado com `isPublicTokenShape`; sem login)
- Create: `src/lib/validations/order-payment.ts` — `createOrderChargeSchema = z.object({ method: z.enum(['PIX','CREDIT_CARD']), installments: z.coerce.number().int().min(1).max(12).optional(), document: z.string().trim().optional() })`
- Test: `src/app/api/public/os/__tests__/payment.test.ts`

**Interfaces:**
- Consumes: Task 7 (`paymentBlockState`, `createOrderCharge`, `cancelOpenCharge`, `syncOrderCharge`, `ChargeError`).
- `ChargeError` → 400 `{ error: message, code }`; `AsaasError` → 502 `{ error: 'Não foi possível gerar a cobrança agora. Tente novamente.' }` (mensagem do Asaas só no log).

- [ ] **Step 1: Testes que falham**: token com formato inválido → 404; GET público não tem `alerts`; POST com `method: 'BOLETO'` → 400; `ChargeError('DOCUMENTO_INVALIDO')` → 400 com `code`.
- [ ] **Step 2:** `npx vitest run src/app/api/public/os` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mesmo comando → PASS.
- [ ] **Step 5:** Commit `feat(pagamentos): rotas do pagamento da OS para a equipe e o link público`.

### Task 10: Bloco "Pagamento" no link público e no diálogo da OS

**Files:**
- Create: `src/components/payments/OrderPaymentBlock.tsx`, `src/hooks/api/use-order-payment.ts`
- Modify: `src/components/orders/PublicOrderView.tsx` e `src/app/os/[token]/page.tsx` (passa o token; bloco depois do resumo de valores), `src/app/(authenticated)/orders/page.tsx` (bloco no diálogo, depois de `OrderPickupPanel`, só com `showValues`)

**Interfaces:**
- Consumes: Task 9 (rotas); `formatBRL` de `src/lib/billing/labels.ts`; máscara `cpfCnpj` do `Input`.
- Props: `OrderPaymentBlock({ source: { kind: 'public'; token: string } | { kind: 'staff'; orderId: string } })`.
- Comportamento:
  - não disponível → não renderiza nada (equipe vê uma linha com o motivo, ex.: "Pagamento online desligado para esta empresa");
  - escolha "Pix" / "Cartão"; se `needsDocument`, campo "CPF ou CNPJ do pagador" antes do botão;
  - Pix: imagem do QR (`data:image/png;base64,`), copia-e-cola com botão "Copiar" (mesmo fallback de `execCommand` da caixa de link da assinatura), validade;
  - Cartão: select "Parcelas" com `1x de R$ …` até `maxInstallments`, botão "Pagar com cartão" abre `invoiceUrl` em nova aba;
  - consulta GET a cada 5 s enquanto houver cobrança `PENDING` e a aba estiver visível; ao virar paga mostra "Pagamento confirmado" e, na equipe, atualiza a OS (invalida a lista de OS);
  - equipe: botões "Copiar link de pagamento", "Sincronizar com o Asaas", "Cancelar cobrança"; alertas (`VALOR_DIFERENTE`: "Valor pago diferente do total da OS"; `DUPLICIDADE`: "Pagamento em duplicidade: estorne pelo painel do Asaas"; `ESTORNO`: "Pagamento estornado ou contestado").

- [ ] **Step 1:** Implementar componente e hook.
- [ ] **Step 2:** `npx tsc --noEmit` e `npm run lint` limpos; `npx vitest run` todo verde.
- [ ] **Step 3:** No navegador, com empresa de teste ativa no sandbox e ngrok: OS finalizada → link público → Pix com CPF válido → QR aparece; `receiveInCash` no sandbox → em até 5 s "Pagamento confirmado" e a OS fica `PAID` na lista da equipe; cartão 3x → página do Asaas abre em nova aba (sem pagar). Limpar os dados de teste depois.
- [ ] **Step 4:** Commit `feat(pagamentos): bloco de pagamento por Pix e cartão na OS`.

### Task 11: Guia e conferência final

**Files:**
- Modify: `docs/asaas-assinatura.md` (nova seção "Pagamento da OS": variáveis `SECRETS_ENCRYPTION_KEY` e `ASAAS_WEBHOOK_BASE_URL`, como liberar em Empresas, como a empresa cola a chave, teste no sandbox com ngrok, o que conferir em produção)

- [ ] **Step 1:** Escrever a seção.
- [ ] **Step 2:** `npx vitest run`, `npx tsc --noEmit`, `npm run lint` → tudo verde.
- [ ] **Step 3:** Commit `docs(pagamentos): guia do pagamento da OS`.
