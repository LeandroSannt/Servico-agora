# Ciclo de cobrança da assinatura (mensal, trimestral, semestral, anual)

Desenho curto, aprovado em 09/12/2026. Complementa `2026-12-09-pagamentos-asaas-design.md` (Fase 1).

## Por quê
O dono da plataforma quer cobrar empresas em ciclos diferentes do mensal, com preço próprio para cada
empresa (ex.: desconto em quem paga o ano).

## Abordagens
- **A) Tabela de planos** (cadastro de planos com ciclo e preço, escolhido na criação). Descartada pelo
  dono: prefere definir o preço por empresa.
- **B) Ciclo e preço por empresa (escolhida).** Na criação da assinatura, o admin escolhe o ciclo e digita o
  valor de cada cobrança. Sem cadastro de planos.

## Desenho
- `CompanySubscription.cycle` (texto, padrão `MONTHLY`): `MONTHLY | QUARTERLY | SEMIANNUALLY | YEARLY`
  (os nomes do Asaas). Coluna nova e aditiva: as assinaturas existentes ficam mensais.
- Criar assinatura recebe `cycle` (padrão `MONTHLY` se omitido) e envia ao Asaas no lugar do `MONTHLY` fixo.
  A primeira fatura vence no próximo `dueDay`, como hoje; o Asaas gera as seguintes a cada 1/3/6/12 meses.
- O valor digitado é o valor de cada cobrança do ciclo. O campo interno continua `monthlyValue` (sem
  renomear coluna); na tela vira "Valor", acompanhado do ciclo ("R$ 269,90 / trimestral").
- Tela: campo "Ciclo" no formulário de criação; lista e detalhe mostram o ciclo junto do valor.
- Não muda: tolerância, bloqueio, e-mails, link de pagamento, "Alterar valor".

## Decisões do construtor (podem ser revistas)
- Trocar o ciclo de uma assinatura existente = cancelar e criar de novo. Sem ação "trocar ciclo" por
  enquanto (o `PUT` de ciclo no Asaas e o efeito nas faturas já geradas não foram testados no sandbox).
- Adotar uma assinatura ACTIVE já existente no Asaas (recuperação de falha) continua ignorando os dados
  pedidos, inclusive o ciclo (já registrado como pendência conhecida).

## Verificação
Testes do cliente (envia o `cycle`), da validação (aceita só os quatro ciclos; padrão mensal) e dos
rótulos; uma assinatura trimestral criada no sandbox deve aparecer no Asaas com `cycle: QUARTERLY`.
