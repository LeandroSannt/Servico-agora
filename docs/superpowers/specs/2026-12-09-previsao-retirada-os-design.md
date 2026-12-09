# Previsão de retirada na OS — design

## Por quê

A oficina precisa saber quando cada cliente vem buscar o equipamento, para priorizar o
serviço e ver quem já passou do combinado. Hoje a OS não guarda essa previsão e a
listagem ordena só por data de criação.

## O que é

- Campo **data e hora de retirada** (`pickupAt`) na OS: previsão de quando o cliente busca.
- O ciclo continua terminando em **Pago** (o cliente paga ao retirar). Nenhum status novo.
- Enquanto a OS **não está Paga**:
  - **Atrasada**: passou do horário previsto (vale também para Finalizada — bike pronta e
    cliente não veio). Linha em vermelho, alerta "Retirada atrasada".
  - **Retirada próxima**: faltam 2 horas ou menos. Linha em âmbar, alerta "Retirada próxima".
- Paga: sem alerta.

## Regras

- Obrigatório ao **criar** OS. OS já existentes ficam sem previsão (sem alerta) até alguém definir.
- Definir pela primeira vez (era vazio) não pede motivo.
- **Alterar** uma previsão existente exige **motivo**; cada alteração vai para um histórico
  (data anterior, data nova, motivo, quem alterou, quando), mostrado no detalhe da OS.
- Data no passado é aceita (OS lançadas retroativamente já existem hoje com data de criação editável).
- Limiar de "próxima": 2 horas, fixo.

## Abordagens consideradas (ordenação com paginação no servidor)

1. **Duas consultas emendadas — escolhida.** Não pagas por `pickupAt asc nulls last, createdAt desc`;
   depois pagas por `createdAt desc`. A paginação junta as duas pelos totais de cada uma.
   Reaproveita o `where` atual sem duplicar filtros.
2. SQL à mão com `CASE` no `ORDER BY`: uma consulta só, mas duplica todos os filtros em SQL.
3. Coluna auxiliar de ordenação mantida a cada troca de status: frágil se algum caminho esquecer de atualizar.

`paidAt` não serve como chave porque não é limpo quando a OS volta de Pago.

## Ordem da listagem

1. Não pagas com previsão, da mais antiga para a mais distante (atrasadas naturalmente primeiro).
2. Não pagas sem previsão, mais recentes primeiro.
3. Pagas, mais recentes primeiro.

## Modelo

- `ServiceOrder.pickupAt DateTime?` (`pickup_at`) + índice.
- Nova tabela `OrderPickupChange`: `id`, `orderId` (cascade), `previousPickupAt`, `newPickupAt`,
  `reason`, `changedById` (User), `createdAt`.

## Telas

- **OrderForm**: campo `datetime-local` "Previsão de retirada". Na edição, se o valor mudar e
  já existia previsão, aparece "Motivo da alteração" (obrigatório).
- **Listagem**: coluna "Retirada" com data/hora e selo do alerta; fundo da linha conforme o estado;
  no celular, a informação vai inline como as demais. Estado recalculado a cada minuto no navegador.
- **Detalhe (OrderReceipt)**: mostra a previsão e, abaixo, o histórico de alterações com motivo.

## Fora do escopo

- Mostrar a previsão no link público / área do cliente.
- Notificar o cliente (WhatsApp/e-mail) sobre a previsão ou atraso.
- Limiar configurável por loja.

## Decisões minhas (para revisar)

- Alterar a previsão acontece pelo formulário de edição da OS (um caminho só), não por botão separado.
- Data no passado é aceita.
- Previsão aparece também no comprovante (detalhe) da OS.
