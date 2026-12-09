# F06 — Cancelamento de evento · Spec

PRD: §3 F06. Wave W4 (paralela). Consome: P02.2 (página de gestão + `registerManagementSection`), P02.4/P02.5 (estado do evento, edição bloqueada), P03.1/P03.3 (tickets; `applyGatewayResult` só altera `pending`). Provê: ação de cancelamento.

## Arquivos

- `src/features/cancellation/service.js` — `cancelEvent(organizerId, eventId)`.
- `src/features/cancellation/routes.js` — rota POST e seção "Cancelar evento".

## `cancelEvent` — R11, uma transação

1. `SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE` (mesma trava das compras: nenhuma compra entra entre o cancelamento e a atualização dos tickets).
2. Não encontrado → `null` (404). `status <> 'published'` → erro "Só é possível cancelar um evento publicado".
3. `UPDATE events SET status='cancelled', cancelled_at=now()`.
4. `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' END, updated_at=now() WHERE event_id=$1 AND status IN ('pending','confirmed')`.
5. Commit. Os status mudam de forma síncrona (bem dentro dos 10 s de R11).

## Por que a resposta tardia do gateway não muda nada

`applyGatewayResult` (F03) faz `UPDATE … WHERE id=$1 AND status='pending'`. Depois do cancelamento nenhum ticket do evento está `pending`, então o update afeta 0 linhas. Se o worker do gateway estiver no meio de um update do mesmo ticket, a linha está travada; o `UPDATE` do cancelamento espera e reavalia o `CASE` sobre o valor já commitado (`confirmed` → `refunded`, `declined` fica). As jobs do gateway continuam sendo consumidas, sem efeito.

## Efeitos nas outras features (já garantidos por elas)

- Vitrine/API (`listOnSale` só `published`) → some. Compra → `event_not_available` (404 na API).
- Edição/publicação (F02) → 409; página de gestão sem formulário de edição e sem botão "Cancelar".
- Check-in (F05) → "Evento cancelado". Vagas (F02) → 0.

## Web

- Seção (`order: 90`) visível só para evento publicado: `<form method="post" action="/organizer/events/:id/cancel">` com botão "Cancelar evento" e aviso de irreversibilidade (confirmação via `onsubmit="return confirm(...)"`).
- `POST /organizer/events/:id/cancel` → 302 para a página de gestão com aviso "Evento cancelado"; rascunho/já cancelado → 409 com a mensagem; outro dono → 404.
- Página de evento cancelado mostra o selo "Cancelado".
