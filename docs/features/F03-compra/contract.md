# F03 — Contrato

## Pré-requisitos

- `npm run up` no commit avaliado (gateway em escala real, `GATEWAY_DELAY_SCALE=1`); `WEB=http://localhost:3000`.
- Organizador A cria e publica eventos pela UI/curl (F02). Participante novo criado por `POST /signup`.
- Consultas de status via `docker compose exec -T db psql -U catraca -tAc "select status from tickets where code='…'"` são aceitas como evidência; F04 ainda não existe.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F03-T1 | Participante novo (signup) compra E1 (lotação 2) com `cardNumber=4000000000000001` via `POST /events/<E1>/purchase`; mede o tempo de resposta | `302 /my-tickets` em < 1 s. |
| F03-T2 | `GET /my-tickets` imediatamente e depois de ≤ 5 s | Linha com nome de E1, "pendente" e código de 8 caracteres; depois "confirmado" com o mesmo código. |
| F03-T3 | Compra com `cardNumber=123` e com 17 dígitos | `422` "O número do cartão deve ter 16 dígitos"; nenhum ticket novo no banco. |
| F03-T4 | Compra com final 0004 → logo depois, vitrine mostra vagas; após 30–40 s, status | Enquanto pendente ocupa vaga (vagas −1); vira `declined` entre 30 e 40 s e a vaga volta. |
| F03-T5 | Finais 0002 e 9999 | `declined` em 2–5 s. Final 0003 → `confirmed` em 30–40 s. |
| F03-T6 | E1 sem vagas (2 ocupadas): `GET /` como participante | Cartão de E1 mostra "Ingressos esgotados" e não mostra o formulário. |
| F03-T7 | `POST /events/<E1>/purchase` com E1 esgotado | `409` com "Ingressos esgotados"; nenhum ticket novo. |
| F03-T8 | `npm run gates` → teste "30 compras simultâneas" (5 eventos de lotação 5, 30 compras paralelas cada) | Cada rodada: exatamente 5 sucessos e 25 `sold_out`; `occupied <= capacity` em todos. |
| F03-T9 | Compra 1 ingresso a R$ 100,00; organizador muda preço para R$ 150,00; compra outro | `select price_cents from tickets` → 10000 e 15000. |
| F03-T10 | Visitante `POST /events/<E1>/purchase`; visitante `GET /` | `302 /login`; vitrine mostra "Entre para comprar". |
| F03-T11 | Rascunho: `POST /events/<draft>/purchase` | `404`; nenhum ticket. |
| F03-T12 | Códigos: `select count(distinct code) = count(*) from tickets` | `t`; índice único em `tickets.code`. |
| F03-T13 | Reiniciar o app com compra pendente (`docker compose restart app` logo após compra 0001) | Ticket ainda vira `confirmed` (fila durável). |
| F03-T14 | Organizador logado: `GET /` | Não mostra formulário de compra. |
| F03-T15 | Com E1 (lotação 2) com 2 ingressos comprados pela vitrine (pendentes ou confirmados), A edita `capacity=1` | `422` "A lotação não pode ser menor que as vagas ocupadas (2)"; `capacity=3` é aceito. |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F03-C1 | F03-T1, F03-T2 |
| F03-C2 | F03-T3 |
| F03-C3 | F03-T2, F03-T4, F03-T5, F03-T13 |
| F03-C4 | F03-T4 |
| F03-C5 | F03-T6, F03-T7 |
| F03-C6 | F03-T8 |
| F03-C7 | F03-T2, F03-T12 |
| F03-C8 | F03-T9 |
| X02 (F01→F03) | F03-T1, F03-T2, F03-T10, F03-T14 |
| X03 (F02→F03) | F03-T4, F03-T6, F03-T11, F03-T15 |
