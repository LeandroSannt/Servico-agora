# Pagamentos com Asaas: assinatura das empresas e pagamento da OS

Data: 2026-12-09 · Situação: Fase 1 feita; Fase 2 com liberação do gateway pelo super admin (ajuste de 09/12)

## Intenção

Hoje o sistema não cobra nada: a mensalidade das empresas é controlada por fora e a OS é marcada como paga à mão. Queremos:

1. **Assinatura** — o dono do sistema (SUPER_ADMIN) cobra cada empresa (matriz) mensalmente pela conta Asaas dele, acompanha quem está em dia e o sistema bloqueia sozinho quem atrasa, avisando por e-mail antes.
2. **Pagamento da OS** — o cliente final paga a OS finalizada por Pix ou cartão, o dinheiro cai na conta Asaas da própria empresa, e a OS vira paga sozinha.

## Objetivos

- Super admin vê e administra a assinatura de cada empresa numa tela própria.
- Empresa atrasada é bloqueada após a tolerância e liberada automaticamente ao pagar.
- Gateway de pagamento da OS é opcional por empresa (matriz): só o super admin libera ou bloqueia, na tela Empresas.
- Pix aparece dentro do detalhe da OS (QR code e copia-e-cola), sem sair do sistema.
- Baixa automática: pagamento confirmado → OS `PAID`, com os mesmos efeitos do botão "Pagar" atual.

## Fora do escopo

- Comissão do dono do sistema sobre pagamentos de OS (split) e subcontas Asaas.
- Mercado Pago ou qualquer outro gateway.
- Boleto na OS; pagamento parcial; mais de um pagamento por OS.
- Formulário de cartão dentro do sistema (dados de cartão nunca passam pelo nosso servidor).
- Emissão de nota fiscal.
- Planos com preço automático por quantidade de lojas (o valor é definido à mão por empresa).
- Estorno iniciado pelo sistema (é feito no painel do Asaas).

## O que não pode acontecer

- OS marcada como paga sem pagamento confirmado, ou paga duas vezes.
- Chave de API de uma empresa visível em texto puro no banco, em log ou devolvida inteira pela API.
- Webhook aceito sem validar o token.
- Empresa bloqueada por falha nossa (webhook perdido) sem um jeito de o super admin liberar na hora.
- Bloqueio da empresa derrubar o link público da OS ou a área do cliente final.

## Restrições do que já existe

- O tenant é `Company`; `Store` fica abaixo. Config de integração por empresa já segue o padrão de `WhatsAppConfig` (1:1 com `Company`).
- A sessão vem do NextAuth (`src/lib/auth-utils.ts`); `Company.isActive` é o único bloqueio hoje.
- A OS (`ServiceOrder`) tem `totalAmount`, `paidAt`, `publicToken` e status `PAID`; a baixa manual está em `PATCH /api/orders/[id]` (grava `paidAt`, manda recibo por WhatsApp). OS `isVipOrder` tem total 0.
- `Client.document` (CPF/CNPJ) é opcional, e o Asaas exige CPF/CNPJ do pagador.
- Não existe rota de webhook de entrada nem criptografia de segredos no banco.
- E-mail já sai por SMTP (`src/lib/email.ts`).
- Não existe tela interna de "detalhe da OS": a equipe usa diálogos em `src/app/(authenticated)/orders/page.tsx`. O detalhe visto pelo cliente é `src/app/os/[token]/page.tsx` (link público) e `src/app/(client-area)/cliente/os/[id]/page.tsx`.
- Asaas: cobranças em `/v3/payments`, QR do Pix em `/v3/payments/{id}/pixQrCode`, assinaturas em `/v3/subscriptions`, webhook autenticado pelo cabeçalho `asaas-access-token`. Cartão confirma na hora (`PAYMENT_CONFIRMED`) e o dinheiro cai em 32 dias (`PAYMENT_RECEIVED`).

## Abordagens consideradas

**A. Cada empresa com conta Asaas própria e chave de API colada no sistema (escolhida).** A assinatura usa a conta do dono, com a chave no `.env`. Não depende de aprovação do Asaas além do cadastro normal de cada empresa, e o dinheiro da OS nunca passa pelo dono do sistema. Custo: a empresa precisa abrir a conta e copiar a chave; não há como cobrar comissão por pagamento.

**B. Subcontas Asaas criadas pela conta do dono.** Ativação mais fluida e permite split. Descartada: a avaliação regulatória inicial limita a 10 subcontas, R$ 2.000 por subconta e 60 dias, depois exige adequação ao BaaS e pode ter taxa de criação — peso demais para quem só quer a mensalidade.

**C. Mercado Pago por OAuth.** Descartada na comparação de taxas (cartão e parcelado bem mais caros, assinatura centrada em cartão).

## Desenho

### Base comum

- `src/lib/asaas/`: cliente HTTP fino (produção e sandbox, escolhido por variável de ambiente), tipos dos eventos, e uma função por operação usada.
- Criptografia de segredos: AES-256-GCM com chave em variável de ambiente (`SECRETS_ENCRYPTION_KEY`). Vale para a chave de API de cada empresa e para o token do webhook dela.
- Tabela de eventos de webhook processados (id do evento do Asaas, único) para ignorar repetições.
- Modo simulado para desenvolvimento e testes, no mesmo espírito do `META_MOCK`.

### Fase 1 — Assinatura das empresas

**Dados.** Novo model `CompanySubscription` (1:1 com `Company`): valor mensal, dia de vencimento, forma de cobrança (boleto/Pix ou cartão), id do cliente e da assinatura no Asaas, situação, vencimento mais antigo em aberto, link da fatura em aberto, data do aviso de bloqueio enviado, e uma liberação manual com data de validade. Model `SubscriptionInvoice` com o histórico de cobranças (id no Asaas, valor, vencimento, pago em, situação, link).

**Situações.** `SEM_ASSINATURA` (não cobrada, nunca bloqueia — empresas atuais começam assim), `EM_DIA`, `ATRASADA`, `BLOQUEADA`, `CANCELADA`.

**Tela do super admin** (feita dentro da tela Empresas, só SUPER_ADMIN; a tela `/admin/assinaturas` foi removida): lista de empresas com valor, próximo vencimento, situação e dias de atraso; filtro por situação. No detalhe da empresa: criar assinatura (valor, dia, forma), alterar valor, cancelar, histórico de faturas com link, "liberar acesso até a data X" e "bloquear agora".

**Ciclo.** Criar assinatura cria o cliente (CNPJ, nome e e-mail da `Company`) e a assinatura mensal no Asaas. O Asaas gera as cobranças e manda os lembretes de cobrança dele por e-mail. O webhook da conta do dono atualiza faturas e situação:

- cobrança criada → registra a fatura;
- paga (`PAYMENT_CONFIRMED` ou `PAYMENT_RECEIVED`) → fatura paga; se não sobra fatura vencida, situação `EM_DIA`;
- vencida (`PAYMENT_OVERDUE`) → situação `ATRASADA` e e-mail nosso ao e-mail da empresa e aos COMPANY_ADMIN: "o acesso será bloqueado em DD/MM", com o link da fatura.

**Bloqueio.** Tolerância de 7 dias após o vencimento (valor em variável de ambiente). O bloqueio é calculado na hora, sem depender de agendador: empresa está bloqueada se tem fatura vencida há mais que a tolerância e não tem liberação manual válida, ou se o super admin bloqueou à mão. Um segundo e-mail ("faltam 2 dias") sai por uma rota de rotina diária protegida por segredo, chamada por cron na VPS; se a rotina falhar, o bloqueio continua funcionando.

**Precedência.** Da mais forte para a mais fraca: (1) bloqueio manual do super admin — vale até ele clicar em "desbloquear", pagamento não desfaz; (2) "liberar até a data X" — suspende só o bloqueio por atraso, até a data; (3) bloqueio por atraso — some sozinho quando não sobra fatura vencida além da tolerância. `Company.isActive` continua como está hoje (impede o login) e é independente da assinatura.

**Cancelar assinatura.** Cancela a assinatura no Asaas e exclui as cobranças ainda não vencidas. A situação vira `CANCELADA`, que se comporta como `SEM_ASSINATURA`: não cobra e não bloqueia por atraso (faturas vencidas antigas ficam no histórico, sem efeito). Para cortar o acesso de quem saiu, o super admin usa "bloquear agora" ou desativa a empresa.

**Efeito do bloqueio.** Usuários da empresa (COMPANY_ADMIN, MANAGER, EMPLOYEE) conseguem entrar, mas qualquer página autenticada leva para `/assinatura-pendente` e as APIs autenticadas respondem 402. A página mostra o valor, o vencimento e o botão da fatura para COMPANY_ADMIN; para os demais, "fale com o administrador". SUPER_ADMIN nunca é bloqueado. Link público da OS, área do cliente e webhooks continuam funcionando. Enquanto `ATRASADA`, o COMPANY_ADMIN vê uma faixa no topo com a data do bloqueio e o link da fatura.

### Fase 2 — Pagamento da OS

**Dados.** Novo model `PaymentGatewayConfig` (1:1 com `Company`): liberado pelo super admin ou não, chave de API cifrada, token do webhook cifrado, id do webhook no Asaas, ambiente, máximo de parcelas (padrão 1, até 12). Novo model `OrderPayment`: OS, id da cobrança no Asaas, forma (Pix ou cartão), valor, situação, link da fatura, payload e validade do Pix, pago em. Em `ServiceOrder`, um campo de forma de pagamento (`MANUAL`, `PIX_ONLINE`, `CARTAO_ONLINE`) preenchido na baixa.

**Liberação (só SUPER_ADMIN, na tela Empresas).** Uma chave do Asaas por matriz; vale para todas as lojas dela. Na lista de Empresas, o super admin liga ou desliga "Pagamento pelo gateway" de cada empresa (coluna/indicador na linha e chave na janela da empresa). COMPANY_ADMIN não liga nem desliga.

**Chave da conta (COMPANY_ADMIN da empresa ou SUPER_ADMIN, em Configurações).** Colar a chave → o sistema valida a chave no Asaas e registra o webhook na conta da empresa pela API (URL `/api/webhooks/asaas/empresa/[companyId]`, token gerado por nós). A leitura devolve só os 4 últimos caracteres da chave, como o WhatsApp faz. O COMPANY_ADMIN só vê essa tela depois que o super admin liberou.

**Webhook pausado.** O sistema confere a situação do webhook de cada empresa (ao abrir a tela Pagamentos e na rotina diária). Se o Asaas pausou a fila ou o webhook foi apagado no painel, a tela Pagamentos e a coluna em Empresas mostram o aviso e o botão "Reativar", que reabre a fila ou cria um webhook novo. Enquanto isso, "Sincronizar com o Asaas" na OS continua puxando o pagamento.

**Ativo = liberado pelo super admin e chave válida com webhook registrado.** Na tela Empresas o super admin vê as três situações: bloqueado, liberado aguardando a chave, ativo. Desligar esconde os botões de pagamento na hora; cobranças já abertas continuam sendo conciliadas pelo webhook.

**Onde aparece.** Um mesmo bloco "Pagamento" em três lugares, quando a OS está `FINISHED`, tem total maior que zero, não é VIP e o gateway da empresa está ligado:

- link público `/os/[token]`;
- área do cliente `/cliente/os/[id]`;
- diálogo da OS na tela da equipe (para mostrar o QR no balcão ou copiar o link do cartão).

**Fluxo.** O bloco oferece "Pix" e "Cartão".

- Se o cliente não tem CPF/CNPJ cadastrado, pede antes e grava em `Client.document`.
- **Pix:** cria a cobrança e mostra QR code e copia-e-cola dentro do próprio bloco. A tela consulta a situação a cada poucos segundos e troca para "Pagamento confirmado" sozinha.
- **Cartão:** o cliente escolhe o número de parcelas no nosso bloco (de 1 até o máximo configurado pela empresa, mostrando o valor de cada parcela); a cobrança é criada já com esse parcelamento e a página de fatura do Asaas abre em nova aba. A tela da OS fica aguardando do mesmo jeito.
- Uma OS tem no máximo uma cobrança aberta. Trocar de forma cancela a anterior no Asaas antes de criar a nova. O valor é sempre o `totalAmount` atual; se o total mudar com cobrança aberta, ela é cancelada.

**Baixa.** O webhook da empresa valida o token, acha o `OrderPayment` e, em `PAYMENT_CONFIRMED` ou `PAYMENT_RECEIVED`, chama a mesma rotina da baixa manual (extraída de `PATCH /api/orders/[id]` para uma função compartilhada): status `PAID`, `paidAt`, forma de pagamento e recibo por WhatsApp. É idempotente: OS já paga não repete nada. Se a OS foi paga à mão com cobrança aberta, a cobrança é cancelada no Asaas. 

**Dinheiro fora de hora.** Por isso uma OS pode ter vários `OrderPayment` (no máximo um aberto). Se chega pagamento de uma cobrança que já tínhamos cancelado e a OS ainda está `FINISHED`, o dinheiro entrou: a OS é baixada normalmente, com alerta para a equipe se o valor pago for diferente do `totalAmount` atual. Se a OS já estava paga (baixa manual ou outra cobrança), nada muda na OS: o pagamento fica registrado como "em duplicidade" e a equipe vê um alerta para estornar pelo painel do Asaas.

Estorno ou chargeback não reabre a OS; fica registrado no `OrderPayment` e aparece como alerta na OS para a equipe.

### Ordem

Base comum → Fase 1 → Fase 2. Cada fase tem plano, PR e deploy próprios.

## Decisões tomadas por mim (corrija se não for isso)

- Valor da assinatura fixo, definido à mão por empresa pelo super admin.
- Tolerância de 7 dias; avisos no vencimento e 2 dias antes do bloqueio.
- Empresas existentes entram como `SEM_ASSINATURA` e nada muda para elas até o super admin criar a assinatura.
- Pix aparece nos três lugares listados (link público, área do cliente e diálogo da equipe).
- Mesmo com o gateway liberado pelo super admin, quem cola a chave do Asaas é o admin da empresa (ou o super admin por ela).
- Cartão pela página de fatura do Asaas, parcelas configuráveis por empresa, com a taxa por conta da empresa.
- Cancelar a assinatura não bloqueia a empresa; bloqueio manual só sai por "desbloquear".
- Pagamento que chega para OS já paga não é estornado pelo sistema: vira alerta para a equipe.
- Sem agendador para o bloqueio; só o segundo e-mail depende do cron diário.

## Deixado para quem for implementar

- Nomes exatos de campos, enums e rotas além dos citados.
- Layout das telas, seguindo os componentes existentes.
- Intervalo da consulta de situação e tratamento de Pix expirado.
- Organização dos testes e do modo simulado.
