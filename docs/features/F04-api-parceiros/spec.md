# F04 — API de parceiros · Spec

PRD: §3 F04. Wave W4 (paralela). Consome: P02.1 (tickets), P02.3 (`withSeats`/`availableSeats`), P02.4 (`listOnSale`), P03.1 (`purchase`), P03.2 (gateway). Provê: as três rotas do contrato fixo.

## Arquivos

- `src/features/partner-api/routes.js` — `register(app)` monta um `express.Router()` em `/api/partner`.

## Ordem dos middlewares (importa)

1. `requireApiKey`: compara `X-Api-Key` com `process.env.PARTNER_API_KEY` (padrão `catraca-parceiro-2026`) usando `timingSafeEqual`. Ausente/errada → `401 {"error":"unauthorized"}`. Vem **antes** do parser de JSON para que corpo inválido sem chave dê 401.
2. `express.json({ strict: false })`; erro de parse → `422 {"error":"invalid_request"}`.
3. Rotas; 404 genérico dentro de `/api/partner` → `404 {"error":"not_found"}` em JSON.

## Rotas

### `GET /api/partner/events` → 200

`listOnSale()` + `withSeats()` → `[{ id, name, startsAt, priceCents, availableSeats }]`. `startsAt` em ISO com `-03:00` (`toIsoBrt`).

### `POST /api/partner/events/:eventId/purchases`

Validação de corpo (`invalid_request`, 422): objeto JSON; `buyerEmail` string com formato de e-mail (`EMAIL_RE` de F01); `cardNumber` string de exatamente 16 dígitos. Depois chama `purchase({ eventId, channel: 'partner', buyerEmail, cardNumber })` de F03 e traduz:

| `PurchaseError.code` | HTTP | Corpo |
|---|---|---|
| — (sucesso) | 202 | `{ ticketId, code, status: "pending" }` |
| `invalid_request` | 422 | `{"error":"invalid_request"}` |
| `event_not_available` | 404 | `{"error":"event_not_available"}` |
| `sold_out` | 409 | `{"error":"sold_out"}` |

A ordem 422 → 404 → 409 é garantida porque o corpo é validado antes de `purchase`, e `purchase` verifica existência/estado antes da lotação.

### `GET /api/partner/tickets/:ticketId` → 200

`{ ticketId, code, eventId, status, checkedIn }` para ticket de qualquer canal. Inexistente → `404 {"error":"ticket_not_found"}`.

## Chave

Documentada no README: `catraca-parceiro-2026` (definida em `docker-compose.yml`).

## Notas de implementação

- Registro em `src/app.js` logo após `purchases.register(app)` (antes do 404 HTML). O `express.urlencoded` global continua antes, mas só age em `application/x-www-form-urlencoded`; corpo JSON só é lido pelo parser do router, depois de `requireApiKey`.
- Erros do parser de corpo (`err.type` `entity.*`/`charset.unsupported`) → 422 `invalid_request`; demais erros dentro de `/api/partner` → `500 {"error":"internal_error"}` em JSON (não a página HTML).
