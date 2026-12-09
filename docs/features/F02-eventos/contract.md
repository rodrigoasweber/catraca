# F02 — Contrato

## Pré-requisitos

- Ambiente de pé com `npm run up` no commit avaliado; `WEB=http://localhost:3000`.
- Sessões: `curl -c a.jar -b a.jar -d "email=org.a@catraca.dev&password=catraca123" $WEB/login` (idem B com `b.jar`, participante com `p.jar`).
- Datas: use `date -d "+1 month" +%Y-%m-%dT21:00` (Linux) ou `date -v+1m +%Y-%m-%dT21:00` (macOS) para `startsAt` futuro; ontem para passado.
- Para criar ocupação sem F03: `docker compose exec -T db psql -U catraca -c "insert into tickets(id,event_id,code,status,price_cents,channel) values ('tkt_t1','<id>','TESTE001','pending',10000,'partner')"`.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F02-T1 | Como A, `POST /organizer/events` com `name=E1&startsAt=<+1 mês>&venue=Bar&capacity=2&price=100,00` | `302` para `/organizer/events/evt_…`; a página mostra "Rascunho". |
| F02-T2 | Criar com `capacity=0`, `capacity=1.5`, `price=0`, `name=` vazio | `422` com a mensagem correspondente; nenhum evento criado. |
| F02-T3 | Criar com `startsAt` = ontem | `422` "A data de início precisa estar no futuro". |
| F02-T4 | Editar evento existente com `startsAt` = ontem | `422` com a mesma mensagem; dados não mudam. |
| F02-T5 | Deslogado, `GET /` com E1 em rascunho | Não contém "E1". |
| F02-T6 | `POST /organizer/events/<E1>/publish`; deslogado `GET /` | Contém E1 com "Vagas disponíveis: 2" e "R$ 100,00". |
| F02-T7 | Inserir 2 tickets (1 `pending`, 1 `confirmed`) em E1; editar `capacity=1` | `422` "A lotação não pode ser menor que as vagas ocupadas (2)". |
| F02-T8 | Editar `capacity=3` | `302`; página mostra lotação 3 e "Vagas disponíveis: 1". |
| F02-T9 | Inserir ticket `declined` e `refunded` em E1; vitrine | Vagas disponíveis continuam 1 (só pending+confirmed ocupam). |
| F02-T10 | `GET /organizer/events/<E1>` responde 200 e contém formulário de edição e nome do evento | Página de gestão em URL própria. |
| F02-T11 | Como B, `GET /organizer/events` | Não contém E1. |
| F02-T12 | Como B, `GET /organizer/events/<E1>`, `POST /organizer/events/<E1>` e `POST …/publish` | `404` "Evento não encontrado"; corpo sem nome, local, números de E1. |
| F02-T13 | Marcar E1 `status='cancelled'` no banco; `GET /` e editar E1 | Não aparece na vitrine; edição `409` "Evento cancelado não pode ser editado"; página sem formulário de edição. |
| F02-T14 | `npm run gates` | Passa; `test/f02-events.test.js` cobre T1–T13. |
| F02-T15 | Como participante, `GET /organizer/events/<E1>`; como visitante, idem | `403` / `302 /login` (guarda de F01 vale nas rotas de F02). |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F02-C1 | F02-T1, F02-T2 |
| F02-C2 | F02-T3, F02-T4 |
| F02-C3 | F02-T5, F02-T6, F02-T13 |
| F02-C4 | F02-T7, F02-T8 |
| F02-C5 | F02-T10 |
| F02-C6 | F02-T11, F02-T12 |
| F02-C7 | F02-T6, F02-T8, F02-T9, F02-T13 |
| X01 (F01→F02) | F02-T1, F02-T15 |
