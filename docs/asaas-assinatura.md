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
