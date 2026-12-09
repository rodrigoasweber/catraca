# F05 — Check-in · Spec

PRD: §3 F05. Wave W4 (paralela). Consome: P02.2 (página de gestão escopada + `registerManagementSection` + `getOwnedEvent`), P02.1 (status do evento), P03.1/P03.3 (tickets com `code`/`status`). Provê: seção "Check-in" e `checkIn`.

## Arquivos

- `src/features/checkin/service.js` — `checkIn(eventId, rawCode)`.
- `src/features/checkin/routes.js` — `register(app)`: rota POST e registro da seção.

## `checkIn(eventId, rawCode)` — R10, em transação

`code = rawCode.trim().toUpperCase()`.

1. `SELECT t.* , e.status AS event_status FROM tickets t JOIN events e … WHERE t.code = $code AND t.event_id = $eventId FOR UPDATE OF t` → nada: **"Ingresso inválido para este evento"** (código inexistente ou de outro evento).
2. `event_status = 'cancelled'` → **"Evento cancelado"**.
3. `status <> 'confirmed'` → **"Ingresso não confirmado"**.
4. `checked_in` → **"Ingresso já utilizado"**.
5. `UPDATE tickets SET checked_in = true` → **"Entrada liberada"**.

Retorna `{ result: 'invalid'|'event_cancelled'|'not_confirmed'|'already_used'|'ok', message }`. O `FOR UPDATE` impede duas entradas com o mesmo código em leituras simultâneas.

## Web

- Seção registrada na página de gestão (`order: 20`): formulário `POST /organizer/events/:id/checkin` com campo `code`. O campo continua disponível mesmo em evento cancelado (vale a lista de R10).
- `POST /organizer/events/:id/checkin`: `getOwnedEvent(user.id, id)`; outro dono/inexistente → 404 "Evento não encontrado" (R13). Senão re-renderiza a página de gestão (200) com `<p class="checkin-result" data-result="ok">Entrada liberada</p>`.
