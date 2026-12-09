# F06 — Contrato

## Pré-requisitos

- `npm run up` no commit avaliado (gateway em escala real); `WEB=http://localhost:3000`; sessões de A e B.
- Consulta de status pelo banco (`docker compose exec -T db psql -U catraca -tAc "select status from tickets where id='…'"`) ou, se F04 estiver na base avaliada, pela API.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F06-T1 | A cria e publica E3 (lotação 5); participante compra com final 0003 (T5) e logo depois com 0001 (T6); aguarda T6 `confirmed` | T5 `pending`, T6 `confirmed`. |
| F06-T2 | Antes de 30 s da compra de T5, `POST /organizer/events/<E3>/cancel` | `302` para a página de gestão, que mostra "Cancelado". |
| F06-T3 | ≤ 10 s após T2: status de T5 e T6 | T5 `cancelled`, T6 `refunded`. |
| F06-T4 | 45 s após a compra de T5 | T5 continua `cancelled` (resposta tardia ignorada). |
| F06-T5 | Vitrine deslogada; `GET /api/partner/events` (se F04 presente) | E3 ausente. |
| F06-T6 | Participante `POST /events/<E3>/purchase`; API `POST …/E3/purchases` (se F04 presente) | `404` / `404 {"error":"event_not_available"}`; nenhum ticket novo. |
| F06-T7 | `GET /organizer/events/<E3>` | Sem formulário de edição e sem botão de cancelar. |
| F06-T8 | `POST /organizer/events/<E3>` (editar) e `POST …/publish` | `409` em ambos; dados não mudam. |
| F06-T9 | Cancelar evento em rascunho; cancelar E3 de novo | `409` "Só é possível cancelar um evento publicado". |
| F06-T10 | Como B, `POST /organizer/events/<E3>/cancel` em evento publicado de A | `404`; evento continua publicado. |
| F06-T11 | `npm run gates` | Passa; `test/f06-cancellation.test.js` cobre T1–T10 (com escala de teste). |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F06-C1 | F06-T2, F06-T7, F06-T8, F06-T9 |
| F06-C2 | F06-T5, F06-T6 |
| F06-C3 | F06-T3, F06-T4 |
| X08 (F02→F06) | F06-T5, F06-T7, F06-T8 |
| X09 (F03→F06) | F06-T1, F06-T3, F06-T4, F06-T6 |
