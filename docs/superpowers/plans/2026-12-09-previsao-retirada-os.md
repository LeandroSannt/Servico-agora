# Previsão de retirada na OS — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** OS ganha previsão de retirada (data+hora), com alerta "Retirada próxima"/"Retirada atrasada" na listagem, ordenação pela retirada e histórico de alterações com motivo.

**Architecture:** Coluna `pickupAt` + tabela `OrderPickupChange`. Regras puras em `src/lib/orders/pickup.ts` (estado, decisão de alteração, paginação em dois segmentos). Listagem com `sort=pickup` faz duas consultas Prisma (não pagas, depois pagas). Alteração por `PATCH /api/orders/[id]/pickup` a partir de um painel no detalhe da OS.

**Tech Stack:** Next.js (app router), Prisma 7 + Postgres, Zod 4, React Query, Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-09-previsao-retirada-os-design.md`

## Global Constraints

- Limiar de "próxima": 2 horas (`PICKUP_SOON_MS = 2 * 60 * 60 * 1000`), fixo.
- Status Pago encerra: sem alerta, previsão não pode ser alterada (409).
- Copy: "Previsão de retirada", "Retirada próxima", "Retirada atrasada", "Alterar previsão", "Motivo da alteração".
- Schema no banco local por `npm run db:push` (Prisma precisa de `--config prisma/prisma.config.ts`, já no script); produção roda `prisma db push` no entrypoint. Sem arquivo de migração.
- Depois de `db:push`/`prisma generate`, reiniciar o dev server (porta 3001); não rodar `next build` com ele no ar.
- Testes Vitest não tocam banco. Todo texto novo com cor explícita (`text-gray-900`/`text-gray-700`): o body herda texto claro no modo escuro.
- Commits novos (sem `--amend`); arquivos novos com LF.

## Review Focus

1. OS antiga sem `pickupAt`: sem alerta, fica depois das que têm previsão, e definir a primeira vez não pede motivo.
2. Paginação cruzando o limite entre não pagas e pagas (ex.: 25 não pagas, página 2 de 20): nenhuma OS repetida nem pulada.
3. Horário exatamente no limite: faltando 2h é "próxima"; no instante previsto ainda é "próxima"; 1 ms depois é "atrasada".
4. Alterar para o mesmo horário: não grava histórico e não exige motivo (no-op).
5. Fuso: o `datetime-local` é hora local do navegador; o cliente envia ISO UTC e exibe de volta em hora local — o valor lido no painel tem de bater com o digitado.

---

### Task 1: Schema e regras puras

**Files:**
- Modify: `prisma/schema.prisma` (model `ServiceOrder`, model `User`, novo model)
- Create: `src/lib/orders/pickup.ts`
- Test: `src/lib/orders/__tests__/pickup.test.ts`

**Interfaces:**
- Produces:
  - `ServiceOrder.pickupAt DateTime? @map("pickup_at")` + `@@index([pickupAt])`; relação `pickupChanges OrderPickupChange[]`.
  - `model OrderPickupChange { id cuid; previousPickupAt DateTime? @map("previous_pickup_at"); newPickupAt DateTime @map("new_pickup_at"); reason String?; createdAt DateTime @default(now()) @map("created_at"); orderId → ServiceOrder (onDelete: Cascade); changedById → User relation "OrderPickupChanger" (onDelete: Cascade, ver gotcha NoAction); @@index([orderId]); @@map("order_pickup_changes") }`. `reason` é nulo só quando `previousPickupAt` é nulo.
  - `export const PICKUP_SOON_MS: number`
  - `export type PickupState = 'none' | 'scheduled' | 'soon' | 'overdue'`
  - `export function pickupState(order: { status: string; pickupAt?: string | Date | null }, now: Date): PickupState`
  - `export type PickupChangeDecision = { kind: 'noop' } | { kind: 'apply'; reason: string | null } | { kind: 'error'; message: string }`
  - `export function decidePickupChange(previous: Date | null, next: Date, reason: string | undefined): PickupChangeDecision`
  - `export function pagedSegments(page: number, limit: number, firstTotal: number): { first: { skip: number; take: number }; second: { skip: number; take: number } }`

- [ ] **Step 1: Write the failing tests** in `pickup.test.ts`:

```ts
const now = new Date('2026-12-09T15:00:00.000Z')
const at = (ms: number) => new Date(now.getTime() + ms).toISOString()
// pickupState
expect(pickupState({ status: 'RECEIVED', pickupAt: null }, now)).toBe('none')
expect(pickupState({ status: 'PAID', pickupAt: at(-1) }, now)).toBe('none')
expect(pickupState({ status: 'IN_PROGRESS', pickupAt: at(PICKUP_SOON_MS + 1) }, now)).toBe('scheduled')
expect(pickupState({ status: 'IN_PROGRESS', pickupAt: at(PICKUP_SOON_MS) }, now)).toBe('soon')
expect(pickupState({ status: 'RECEIVED', pickupAt: at(0) }, now)).toBe('soon')
expect(pickupState({ status: 'FINISHED', pickupAt: at(-1) }, now)).toBe('overdue')
// decidePickupChange
const d1 = new Date('2026-12-10T13:00:00.000Z'), d2 = new Date('2026-12-10T17:00:00.000Z')
expect(decidePickupChange(null, d1, undefined)).toEqual({ kind: 'apply', reason: null })
expect(decidePickupChange(d1, new Date(d1), 'x')).toEqual({ kind: 'noop' })
expect(decidePickupChange(d1, d2, '  ')).toEqual({ kind: 'error', message: 'Informe o motivo da alteração' })
expect(decidePickupChange(d1, d2, ' Peça atrasou ')).toEqual({ kind: 'apply', reason: 'Peça atrasou' })
// pagedSegments (limit 20)
expect(pagedSegments(1, 20, 25)).toEqual({ first: { skip: 0, take: 20 }, second: { skip: 0, take: 0 } })
expect(pagedSegments(2, 20, 25)).toEqual({ first: { skip: 20, take: 5 }, second: { skip: 0, take: 15 } })
expect(pagedSegments(3, 20, 25)).toEqual({ first: { skip: 25, take: 0 }, second: { skip: 15, take: 20 } })
expect(pagedSegments(1, 20, 0)).toEqual({ first: { skip: 0, take: 0 }, second: { skip: 0, take: 20 } })
```

- [ ] **Step 2:** `npx vitest run src/lib/orders/__tests__/pickup.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `pickup.ts` (puro, sem Prisma). `overdue` quando `now > pickupAt`; `soon` quando `pickupAt - now <= PICKUP_SOON_MS`. Mensagem de erro exata: `'Informe o motivo da alteração'`. Motivo é `trim()`ado; limite de tamanho fica no Zod (Task 2).
- [ ] **Step 4:** Rodar o teste → PASS.
- [ ] **Step 5:** Editar `schema.prisma` conforme Interfaces; `npm run db:push` e `npx prisma generate --config prisma/prisma.config.ts`; `npx tsc --noEmit` limpo.
- [ ] **Step 6: Commit** `feat(orders): previsão de retirada — schema e regras`.

### Task 2: Validações

**Files:**
- Modify: `src/lib/validations/order.ts`
- Test: `src/lib/validations/__tests__/order.test.ts`

**Interfaces:**
- Produces:
  - `serviceOrderSchema.pickupAt: z.iso.datetime({ error: 'Data de retirada inválida' }).optional()` (string ISO UTC; o POST exige, o PUT ignora).
  - `export const updateOrderPickupSchema = z.object({ pickupAt: z.iso.datetime(...), reason: z.string().max(300, 'Motivo com no máximo 300 caracteres').optional() })` e `export type UpdateOrderPickupData`.
  - Reexportar pelo barrel `@/lib/validations` como os demais.

- [ ] **Step 1: Failing tests:** `serviceOrderSchema` aceita `pickupAt: '2026-12-10T13:00:00.000Z'`, aceita ausente, rejeita `'2026-12-10T10:00'` com `'Data de retirada inválida'`; `updateOrderPickupSchema` rejeita motivo de 301 caracteres com `'Motivo com no máximo 300 caracteres'`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar. **Step 4:** Rodar → PASS.
- [ ] **Step 5: Commit** `feat(orders): validação da previsão de retirada`.

### Task 3: API

**Files:**
- Modify: `src/app/api/orders/route.ts` (POST e GET)
- Create: `src/app/api/orders/[id]/pickup/route.ts`

**Interfaces:**
- Consumes: Task 1 (`decidePickupChange`, `pagedSegments`), Task 2 (`updateOrderPickupSchema`), `requireOrderAccess` de `@/lib/orders/access`.
- Produces:
  - POST `/api/orders`: sem `pickupAt` → 400 `{ error: 'Informe a previsão de retirada' }`; com ele grava `pickupAt: new Date(validatedData.pickupAt)`. Não cria linha de histórico na criação.
  - PUT `/api/orders/[id]`: não muda (ignora `pickupAt`).
  - GET `/api/orders?sort=pickup`: mesma resposta `{ data, pagination }`. Sem `sort` o comportamento atual fica idêntico (clientes/[id] e dashboard dependem dele).
  - `PATCH /api/orders/[id]/pickup` body `UpdateOrderPickupData` → 200 com `{ pickupAt: string }`; 409 `'OS já paga: a previsão de retirada não pode mudar'` se PAID; 400 com a mensagem do `decidePickupChange` em erro; ZodError → 400 como no `pricing/route.ts`.
  - `GET /api/orders/[id]/pickup` → `{ pickupAt: string | null, changes: { id, previousPickupAt, newPickupAt, reason, createdAt, changedBy: { id, name } }[] }`, mais recente primeiro.

- [ ] **Step 1:** GET com `sort=pickup`: compor `notPaid = { AND: [where, { status: { not: 'PAID' } }] }` e `paid = { AND: [where, { status: 'PAID' }] }` (o `where` atual tem `OR` da busca, por isso `AND`). Contar os dois, `pagedSegments(page, limit, notPaidCount)`, buscar cada segmento só se `take > 0` com o mesmo `include`. Ordem: não pagas `[{ pickupAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }]`; pagas `[{ createdAt: 'desc' }, { id: 'asc' }]` (id desempata para a paginação ser estável). `total = notPaidCount + paidCount`.
- [ ] **Step 2:** POST exige e grava `pickupAt`.
- [ ] **Step 3:** Rota `[id]/pickup`: PATCH em `prisma.$transaction` travando a linha (`SELECT status, pickup_at FROM service_orders WHERE id = ${id} FOR UPDATE`, como no pricing), `decidePickupChange`; em `apply` atualiza `pickupAt` e cria `OrderPickupChange` com `changedById: access.user.id`; `noop` devolve 200 sem gravar. GET lista o histórico.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm run lint`, `npm test` limpos.
- [ ] **Step 5:** Verificação contra o banco local num script temporário no scratchpad (não no repo), com limpeza no `finally`: 25 OS não pagas + 3 pagas numa loja de teste; páginas 1–2 de 20 via a mesma lógica do GET não repetem nem pulam ids, as pagas ficam no fim. (Alternativa: verificar pela UI na Task 5.)
- [ ] **Step 6: Commit** `feat(orders): API da previsão de retirada e ordenação`.

### Task 4: Telas

**Files:**
- Create: `src/hooks/use-now.ts`, `src/components/orders/OrderPickupPanel.tsx`, `src/components/orders/PickupBadge.tsx`
- Modify: `src/hooks/api/use-orders.ts`, `src/components/forms/OrderForm.tsx`, `src/app/(authenticated)/orders/page.tsx`

**Interfaces:**
- Consumes: Task 1 (`pickupState`, `PickupState`), Task 3 (rotas).
- Produces:
  - `useNow(intervalMs = 60_000): Date` — re-renderiza a cada minuto.
  - `useOrders` aceita `sort?: 'pickup'` (vai na query string e na queryKey); `Order` ganha `pickupAt?: string | null`.
  - `useOrderPickup(orderId: string)` (GET) e `useUpdateOrderPickup(orderId)` (PATCH; no sucesso invalida `['orders']` e o histórico).
  - `<PickupBadge state={PickupState} />`: `soon` → Badge `warning` com ícone `AlarmClock` e "Retirada próxima"; `overdue` → Badge `danger` com `AlertTriangle` e "Retirada atrasada"; senão nada.
  - `<OrderPickupPanel orderId status pickupAt onChanged? />`.

- [ ] **Step 1: OrderForm (só criação, `!order`)**: input `type="datetime-local"` "Previsão de retirada", obrigatório (mensagem `'Informe a previsão de retirada'` no form); no submit envia `pickupAt: new Date(value).toISOString()`. Na edição não aparece (o painel do detalhe cuida).
- [ ] **Step 2: Listagem** (`orders/page.tsx`): `useOrders({ ..., sort: 'pickup' })`; `const now = useNow()`; nova coluna "Retirada" (sm+) entre Status e "Aberta por" com data/hora `pt-BR` (`dd/mm HH:mm`) ou "—", e o `PickupBadge` embaixo; no mobile, linha inline "Retirada dd/mm HH:mm" + badge, como "Aberta em". Fundo da linha: `soon` → `bg-amber-50 hover:bg-amber-100`, `overdue` → `bg-red-50 hover:bg-red-100` (no lugar do `hover:bg-blue-50/60`).
- [ ] **Step 3: OrderPickupPanel** no modal de detalhe, logo após `OrderReceipt`: mostra "Previsão de retirada: dd/mm/aaaa HH:mm" (ou "Sem previsão") + `PickupBadge`; se não Pago, botão "Alterar previsão" (ou "Definir previsão" quando vazio) abre form inline com `datetime-local` (pré-preenchido em hora local) e "Motivo da alteração" (Textarea, visível e obrigatório só quando já havia previsão); erro da API aparece no painel. Histórico em lista: "dd/mm HH:mm → dd/mm HH:mm · motivo · por Nome em dd/mm HH:mm". Depois de salvar, o `viewOrder` recebe o novo `pickupAt` (via `onChanged`) para o badge atualizar sem fechar o modal.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm run lint`, `npm test` limpos.
- [ ] **Step 5: Commit** `feat(orders): previsão de retirada na listagem e no detalhe`.

### Task 5: Verificação no navegador

- [ ] Reiniciar o dev server (preview `.claude/launch.json`, porta 3001); login admin do seed.
- [ ] Criar OS sem previsão → erro; com previsão em 1h → linha âmbar "Retirada próxima"; outra em -1h → vermelha "Retirada atrasada" e no topo; outra em 2 dias → sem cor.
- [ ] A hora digitada na criação aparece igual na listagem e no painel (fuso).
- [ ] No detalhe da atrasada: alterar sem motivo → erro; com motivo → linha muda de cor e histórico mostra a alteração com nome e motivo.
- [ ] Marcar uma como Paga → sem cor, vai para o fim, painel sem botão de alterar.
- [ ] Console sem erros (aba nova); screenshot da listagem como prova.
