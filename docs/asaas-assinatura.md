# Ativação da assinatura das empresas (Asaas)

Guia para o dono da plataforma ativar a cobrança das assinaturas das empresas em produção.
Cada assinatura tem o seu ciclo (mensal, trimestral, semestral ou anual) e o valor de cada cobrança,
escolhidos ao criá-la; para trocar o ciclo, cancele e crie de novo.
Deploy, `.env` da VPS e comandos do Docker: veja [`deploy/README.md`](../deploy/README.md).

## 1. No Asaas

1. Gere a chave de API da conta de produção (Integrações > Chaves de API).
2. Crie um webhook (Integrações > Webhooks) do tipo cobranças:
   - URL: `https://servicoagora.com.br/api/webhooks/asaas/platform`
   - Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN` (gere um valor aleatório, ex.: `openssl rand -hex 32`; não use a chave de API como token).
   - Fila de envio: sequencial.
   - Eventos: `PAYMENT_CREATED`, `PAYMENT_UPDATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_DELETED`, `PAYMENT_RESTORED`, `PAYMENT_REFUNDED`.

O Asaas envia o token no header `asaas-access-token`, que a rota valida
(`src/app/api/webhooks/asaas/platform/route.ts`). Confirmado na documentação do Asaas
("Sobre os webhooks"): o token é definido na configuração do webhook, vai em toda notificação,
cada conta pode ter até 10 webhooks e cada um recebe só os eventos selecionados. Os nomes exatos
dos campos na tela (inclusive "fila sequencial") não puderam ser confirmados pela documentação:
a página de passo a passo não estava acessível. Confira na tela.

## 2. Na VPS (`/opt/servico-agora/.env`)

O serviço `app` lê o `.env` via `env_file: .env` (`docker-compose.prod.yml`). Esse arquivo só existe na VPS.

```
ASAAS_API_KEY='$aact_prod_...'
ASAAS_ENV=production
ASAAS_WEBHOOK_TOKEN=<token do passo 1>
BILLING_GRACE_DAYS=7
CRON_SECRET=<segredo aleatório, ex.: openssl rand -hex 32>
```

Não defina `ASAAS_MOCK=true` em produção.

**Atenção ao `$` da chave.** A chave do Asaas começa com `$`.
- No `.env` local (Next.js) escreva `\$aact_...`, pois o Next expande variáveis.
- Na VPS, a documentação do Docker diz que a interpolação do Compose vale para valores sem aspas e
  entre aspas duplas, e que valores entre aspas simples são usados literalmente; também diz que a
  interpolação em arquivos `.env` é recurso do Compose CLI (não existe em `docker run --env-file`).
  A documentação consultada não trata do `$$` no `env_file`. Por isso use aspas simples, como acima,
  e confirme o valor recebido pelo container (não cole a saída em lugar nenhum):
  `docker compose -f docker-compose.prod.yml exec app sh -c 'echo ${ASAAS_API_KEY%%_*}'`
  deve mostrar `$aact`. Se vier vazio ou truncado, ajuste o escape (`$$`).

Depois de editar o `.env`, recrie o container:
`docker compose -f docker-compose.prod.yml up -d`.
A chave não é perdida em novos deploys: o `deploy.sh` só altera `APP_IMAGE_TAG`.

## 3. Cron diário (lembretes e avisos de bloqueio)

Guarde o segredo num arquivo só do root, por exemplo `/root/.billing-cron-auth`
(`chmod 600`), com uma linha de cabeçalho: `Authorization: Bearer <CRON_SECRET>`.

Crontab do root (`sudo crontab -e`), às 09:00 de Brasília:

```
CRON_TZ=America/Sao_Paulo
0 9 * * * curl -fsS -X POST -H @/root/.billing-cron-auth https://servicoagora.com.br/api/cron/billing-reminders
```

Se o cron da VPS não aceitar `CRON_TZ` (o relógio costuma estar em UTC), use `0 12 * * *`
(12:00 UTC = 09:00 em Brasília, sem horário de verão). Teste uma vez à mão rodando o
comando `curl` e conferindo que responde 200; resposta 401 = segredo diferente do `CRON_SECRET`.

## 4. Roteiro de teste no sandbox

1. No ambiente de teste, use `ASAAS_ENV=sandbox` e a chave do sandbox (`https://api-sandbox.asaas.com/v3`;
   produção usa `https://api.asaas.com/v3`). Em dev: `ASAAS_MOCK=false` e `ASAAS_API_KEY=\$aact_hmlg_...`.
2. Em Administração → Empresas, clique em "Criar assinatura" na coluna Assinatura de uma empresa de teste.
3. No painel do sandbox do Asaas, abra a cobrança gerada e confirme o pagamento (o sandbox permite).
4. Na coluna Assinatura da tela Empresas, a situação deve passar para "Em dia".
5. Vencimento: no sandbox, crie/edite uma cobrança com data vencida (ou aguarde o `PAYMENT_OVERDUE`) e
   veja a situação virar "Atrasada" e, após `BILLING_GRACE_DAYS`, o bloqueio.
6. Webhook em ambiente local é opcional: o sandbox precisa de uma URL pública (um túnel, ex.:
   ngrok/cloudflared). Sem túnel, use "Sincronizar com o Asaas" para puxar o estado.
   Testado em 09/12/2026 com `ngrok http 3001`: o sandbox entregou `PAYMENT_CREATED`, `SUBSCRIPTION_CREATED`,
   `PAYMENT_RECEIVED` (após `receiveInCash`) e `SUBSCRIPTION_DELETED`, todos com 200; a fatura virou Paga e a
   empresa Em dia só pelo webhook, sem sincronizar. Sem o header `asaas-access-token` a rota responde 401.
   Eventos de assinatura (`SUBSCRIPTION_*`) são aceitos e ignorados. O endereço do ngrok gratuito muda a cada
   reinício: desative o webhook de teste no painel depois.

### Pontos a confirmar no sandbox

- `PUT /subscriptions/{id}` aceita `value` junto com `updatePendingPayments` (reajuste de valor).
- Paginação de `GET /subscriptions/{id}/payments` com mais de uma página (não testado: só havia uma cobrança).
- Cancelar (`DELETE /subscriptions/{id}`) remove as cobranças **pendentes** no Asaas (no teste de 09/12 a
  única cobrança já estava paga e foi mantida, como esperado).

Confirmado no sandbox em 09/12/2026: `GET /subscriptions?customer=` responde
`{ object, hasMore, totalCount, limit, offset, data }`; depois do `DELETE` a assinatura fica `INACTIVE` com
`deleted: true` e deixa de aparecer nessa listagem; criar assinatura, pagar a cobrança
(`receiveInCash`) e "Sincronizar com o Asaas" levam a empresa de "Bloqueada" para "Em dia".

## 5. Recuperação

- Webhook perdido (ex.: VPS fora do ar): em Empresas, abra a assinatura da empresa e use "Sincronizar com o Asaas".
  Se o Asaas pausar a fila de envio após falhas repetidas, verifique e reative-a no painel (confirmar na tela).
  Faturas que o "Sincronizar" encontra já vencidas não geram o e-mail de atraso; o aviso final diário continua cobrindo esse caso.
- Empresa bloqueada por engano: "Liberar acesso até" (informe uma data).
- Bloqueio manual não é desfeito por pagamento: a empresa continua bloqueada até você usar "Desbloquear".

## Checklist final

- [ ] Chave de produção e webhook criados no Asaas
- [ ] `.env` da VPS atualizado, container recriado, `$` da chave conferido
- [ ] Cron instalado e testado
- [ ] Roteiro do sandbox feito e pontos a confirmar resolvidos

## 6. Pagamento da OS

Além da assinatura da plataforma, cada empresa pode receber o pagamento das OS finalizadas
pela conta Asaas da própria matriz. O dinheiro vai para a empresa, não para a plataforma.

### 6.1 Variáveis de ambiente

Veja também `.env.example`.

- `SECRETS_ENCRYPTION_KEY`: chave de 32 bytes em base64, usada para cifrar a chave de API do Asaas
  de cada empresa no banco. Gere com:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
  Guarde-a no `.env` da VPS e em um cofre; sem ela o sistema não consegue ler as chaves salvas.
  **Trocar essa chave depois invalida as chaves do Asaas já salvas**: as empresas terão de colar a chave de novo.
- `ASAAS_WEBHOOK_BASE_URL` (opcional): endereço público usado para montar a URL do webhook de cada empresa
  (`/api/webhooks/asaas/empresa/<companyId>`). Se estiver vazio, usa `AUTH_URL`. Em teste local, use a URL do ngrok.

### 6.2 Liberar em Empresas (super admin)

Em Administração → Empresas, o interruptor **"Pagamento da OS"** fica embaixo da coluna Assinatura
(no celular, é uma faixa no card da empresa). Só o super admin liga e desliga. As situações são:

- **Desligado**: o cliente não vê o bloco (a equipe vê o aviso).
- **Liberado**: a empresa pode cadastrar a chave; ainda aguarda a chave.
- **Ativo**: a chave foi conferida e o webhook está registrado.

### 6.3 Chave do Asaas da empresa

A chave fica na própria empresa: em **Empresas**, clique no ícone de engrenagem (**Configurações**) da
empresa e abra a aba **"Pagamento da OS"**; no celular, menu **⋮ › Configurações**. Na aba,
libere o pagamento pelo gateway, cole a chave de API da conta Asaas da empresa (Integrações › Chaves de API)
e defina o máximo de parcelas no cartão (de 1 a 12). Não é preciso cadastrar webhook no Asaas. O sistema:

- confere a chave com o Asaas;
- registra sozinho o webhook na conta Asaas da empresa, com a URL `/api/webhooks/asaas/empresa/<companyId>`
  e um token gerado pelo próprio sistema;
- guarda a chave cifrada e mostra só os 4 últimos caracteres.

Ao remover a chave, ou ao trocar por uma chave de outra conta, as cobranças abertas são canceladas na
conta antiga e os clientes precisam ser recriados na conta nova (o sistema faz isso sozinho na próxima cobrança).

É preciso que a empresa tenha um e-mail cadastrado (ou um administrador da empresa com e-mail).

### 6.3.1 Taxas do Asaas repassadas ao cliente

Ao salvar a chave, o sistema lê as taxas do contrato da conta Asaas da empresa (`GET /myAccount/fees`):
Pix, cartão à vista, de 2x a 6x, de 7x a 12x e o valor fixo por cobrança do cartão. Enquanto a promoção
do Asaas vale, usa as taxas promocionais. Não é preciso digitar nada: a aba "Pagamento da OS" mostra as
taxas para consulta, com um exemplo de quanto fica uma OS de R$ 100,00, e o botão **"Atualizar"**. O cron
diário também atualiza.

Ao **finalizar a OS**, a opção **"Repassar as taxas do Asaas ao cliente"** vem marcada:

- marcada: o valor cobrado embute a taxa da forma escolhida, calculado para que a loja receba o valor cheio
  da OS (arredondado para cima, ao centavo). O cliente vê o total de cada opção antes de escolher;
- desmarcada: o cliente paga só o valor da OS e a loja absorve a taxa.

A pergunta só aparece quando a matriz está com o pagamento online ativo e a OS tem valor a cobrar.
O Asaas dá alguns Pix grátis por mês; o repasse cobra a taxa do Pix mesmo assim.

### 6.4 Webhook pausado ou removido

Se o Asaas pausar ou remover o webhook da empresa, aparece um aviso na linha da empresa e na aba "Pagamento da OS" das Configurações da empresa,
com o botão **"Reativar"**. A checagem roda todo dia pelo cron de cobrança (`/api/cron/billing-reminders`)
e também ao abrir a janela.

### 6.5 Na OS finalizada

Em uma OS finalizada, com valor maior que zero e que não seja VIP, aparece o bloco **"Pagamento online"**
no link público da OS e no diálogo da OS:

- **Pix**: o botão **"Gerar Pix"** mostra o QR Code e o código copia-e-cola. Se o Pix vencer, aparece
  **"Pix expirado"** e o botão **"Gerar novo Pix"**.
- **Cartão**: o botão **"Continuar para o cartão"** gera a cobrança e o botão **"Pagar com cartão"** abre a
  página da fatura do Asaas, com o parcelamento escolhido. Os dados do cartão são digitados na página do
  Asaas; nunca passam pelo nosso servidor.
- Com a cobrança aberta, o link **"Trocar forma de pagamento"** volta à escolha entre Pix e cartão; a cobrança
  anterior é cancelada e outra é criada.

Regras:

- Se o cliente não tiver CPF/CNPJ cadastrado, a página pede o documento antes de gerar a cobrança.
- A cobrança vence em 3 dias.
- Se o valor da OS ou o repasse das taxas mudar, a cobrança aberta é cancelada e uma nova é criada quando o
  cliente pagar.
- Baixa manual no balcão cancela a cobrança aberta. Se o cliente já tinha pago por ela, a cobrança fica
  registrada como paga.
- OS reaberta depois de paga online não gera nova cobrança.
- A confirmação vem pelo webhook e dá baixa na OS com a forma **Pix online** ou **Cartão online**.
- O botão **"Sincronizar com o Asaas"** consulta a cobrança no Asaas, para casos em que o webhook atrasou.

Alertas para a equipe:

- valor pago diferente do valor cobrado (o da OS, com as taxas quando repassadas);
- pagamento em duplicidade: confira se a baixa manual não foi deste mesmo pagamento antes de estornar pelo
  painel do Asaas;
- estorno ou contestação.

### 6.6 Teste no sandbox com ngrok

1. Em outro terminal, rode `ngrok http 3001` e copie a URL pública (https).
2. No `.env` local, defina `ASAAS_WEBHOOK_BASE_URL` com a URL do ngrok e reinicie o servidor
   (`ASAAS_ENV=sandbox` e a chave `\$aact_hmlg_...` do sandbox, como na seção 4).
3. Em Empresas, libere o **Pagamento da OS** da empresa de teste.
4. Em Empresas, abra as Configurações (engrenagem) da empresa de teste, aba "Pagamento da OS", cole a chave sandbox da conta e salve. O sistema deve mostrar
   a chave com os 4 últimos caracteres e o webhook como ok.
5. Finalize uma OS dessa empresa (valor maior que zero, cliente com CPF/CNPJ se necessário) e gere um Pix
   no bloco "Pagamento online" (botão "Gerar Pix").
6. No painel sandbox do Asaas, abra a cobrança e use **"Confirmar recebimento em dinheiro"**.
7. Volte à OS: deve aparecer **"Pagamento confirmado"**, e a OS deve estar dada como paga com a forma Pix online.

Ao terminar, desative o webhook de teste no painel do Asaas: o endereço do ngrok gratuito muda a cada reinício.

### 6.7 Produção: o que conferir

1. No `.env` da VPS (`/opt/servico-agora/.env`), defina `SECRETS_ENCRYPTION_KEY` e, se necessário,
   `ASAAS_WEBHOOK_BASE_URL`, **antes** do deploy. Use aspas simples, como na seção 2, e confira o `$` da chave
   quando houver.
2. Depois do deploy, libere o Pagamento da OS na empresa e cole a chave de produção em Pagamentos.
3. Na conta Asaas da empresa, em Integrações → Webhooks, confirme que o webhook da empresa aparece com a
   URL `https://servicoagora.com.br/api/webhooks/asaas/empresa/<companyId>`.
4. Faça uma cobrança real de valor baixo (ou use o balcão) e confira que a OS recebe a baixa sozinha pelo webhook.

Lembrete: os dados de cartão nunca passam pelo nosso servidor. Eles são digitados na página da fatura do Asaas.
