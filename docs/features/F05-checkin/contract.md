# F05 — Contrato

## Pré-requisitos

- `npm run up` no commit avaliado; `WEB=http://localhost:3000`; sessões de A, B e participante (ver contrato F02).
- E1 de A publicado com: ticket C1 confirmado (compra na vitrine, final 0001), ticket C2 pendente (final 0003/0004). E2 de B com ticket C3 confirmado.
- Para "Evento cancelado" sem F06: `update events set status='cancelled' where id='<E>'` via `docker compose exec -T db psql -U catraca`.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F05-T1 | Como A, `POST /organizer/events/<E1>/checkin` `code=C1` | `200`, página contém "Entrada liberada". |
| F05-T2 | Mesmo código de novo | "Ingresso já utilizado". |
| F05-T3 | `code=C2` (pendente) | "Ingresso não confirmado". Também para ticket `declined`. |
| F05-T4 | `code=ZZZZZZZZ` | "Ingresso inválido para este evento". |
| F05-T5 | `code=C3` (ticket de E2, de B) no check-in de E1 | "Ingresso inválido para este evento". |
| F05-T6 | `code=` C1 em minúsculas com espaços | Reconhecido (mesma mensagem que o código exato). |
| F05-T7 | E com ticket confirmado sem check-in; marcar E como cancelado; check-in do código | "Evento cancelado" (prioridade sobre "Entrada liberada"); código inexistente continua "Ingresso inválido para este evento". |
| F05-T8 | Como B, `POST /organizer/events/<E1>/checkin` com C1; como participante, idem | `404` sem dados de E1 / `403`. |
| F05-T9 | `select checked_in from tickets where code='C1'` após T1 | `t`; status continua `confirmed`. |
| F05-T10 | `npm run gates` | Passa; `test/f05-checkin.test.js` cobre T1–T9. |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F05-C1 | F05-T1, F05-T2, F05-T3, F05-T4, F05-T7 |
| F05-C2 | F05-T2, F05-T9 |
| X06 (F02→F05) | F05-T5, F05-T8 |
| X07 (F03→F05) | F05-T1, F05-T3 |
