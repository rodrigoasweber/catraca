# F04 — Contrato

## Pré-requisitos

- `npm run up` no commit avaliado; `API=http://localhost:3000`; `KEY=catraca-parceiro-2026`.
- Eventos criados/publicados pelo organizador A via UI ou curl com sessão (F02).

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F04-T1 | As três rotas sem `X-Api-Key` e com `X-Api-Key: errada` (`curl -s -w "%{http_code}"`) | `401` e corpo exatamente `{"error":"unauthorized"}` (6 chamadas). |
| F04-T2 | `GET $API/api/partner/events` com E1 em rascunho | `200`, E1 ausente. |
| F04-T3 | Publicar E1 (lotação 2, R$ 100,00); listar | E1 presente com exatamente `id, name, startsAt, priceCents: 10000, availableSeats: 2`; `startsAt` ISO com offset. |
| F04-T4 | `POST …/E1/purchases` `{"buyerEmail":"t2@example.com","cardNumber":"4000000000000004"}` | `202` `{ticketId, code, status:"pending"}`; listagem mostra `availableSeats` 1. |
| F04-T5 | `GET …/tickets/<ticketId>` imediato e após 45 s | `pending, checkedIn:false` → `declined`; `availableSeats` volta. |
| F04-T6 | Compra com `0001`; `GET` ticket após ≤ 5 s | `confirmed`. |
| F04-T7 | Ordem de erros: `cardNumber:"123"` em evento inexistente → 422; corpo sem `buyerEmail` → 422; `buyerEmail:"x"` → 422; JSON malformado → 422; corpo válido em evento inexistente/rascunho → 404 `event_not_available`; corpo válido em evento esgotado → 409 `sold_out` | Exatamente esses status e corpos. |
| F04-T8 | `GET …/tickets/tkt_naoexiste` | `404 {"error":"ticket_not_found"}`. |
| F04-T9 | Evento novo lotação 5; `seq 30 \| xargs -P 30 …` (passo 15 do fluxo) — 3 rodadas, cada uma em evento novo | Toda rodada: `5 202` e `25 409`. |
| F04-T10 | Ticket comprado na **vitrine** (F03) consultado pela API | `200` com status correto (consulta de qualquer canal). |
| F04-T11 | `npm run gates` | Passa; `test/f04-partner-api.test.js` cobre T1–T10. |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F04-C1 | F04-T1 |
| F04-C2 | F04-T2, F04-T3 |
| F04-C3 | F04-T4 |
| F04-C4 | F04-T7, F04-T9 |
| F04-C5 | F04-T5, F04-T8, F04-T10 |
| X04 (F02→F04) | F04-T2, F04-T3 |
| X05 (F03→F04) | F04-T4, F04-T5, F04-T6, F04-T9 |
