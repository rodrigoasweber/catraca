# F03 — Compra, gateway e "Meus ingressos" · Spec

PRD: §3 F03. Wave W3. Consome: P01.2/P01.3/P01.5, P02.1 (tabela `tickets`), P02.3 (`seats`), P02.4 (vitrine/`listOnSale`). Provê: P03.1–P03.5.

## Compra — `src/features/purchases/service.js`

`purchase({ eventId, channel: 'web'|'partner', userId?, buyerEmail?, cardNumber })`

1. Valida `cardNumber` (`/^\d{16}$/` sobre string) — senão `PurchaseError('invalid_request')` sem tocar no banco.
2. Transação:
   1. `SELECT * FROM events WHERE id = $1 FOR UPDATE` — **trava a linha do evento**; compras do mesmo evento ficam em fila.
   2. Evento inexistente, `draft` ou `cancelled` → `event_not_available`.
   3. `occupied = occupiedSeats(client, eventId)`; se `occupied >= capacity` → `sold_out`.
   4. `INSERT` do ticket `pending`, `price_cents = event.price_cents` (preço vigente), código único (`newTicketCode`, retry em colisão).
   5. Agenda o gateway **na mesma transação** (`gateway.enqueue(client, ticket, cardNumber)`).
3. Retorna `{ ticketId, code, status: 'pending' }` — sem esperar o gateway (R06).

### Garantia de R07 sob concorrência

A contagem e o insert acontecem com a linha do evento travada (`FOR UPDATE`), em `READ COMMITTED`. A próxima transação do mesmo evento só lê a contagem depois do commit da anterior, então `occupied` nunca passa de `capacity`. Edição de lotação (F02) e cancelamento (F06) usam a mesma trava, então também serializam com as compras. Prova: teste com 30 compras simultâneas, repetido em vários eventos (`test/f03-purchase.test.js`) + passo 15 do fluxo do avaliador.

## Gateway simulado — `src/features/purchases/gateway.js`

- Tabela da fundadora em `decide(cardNumber)` → `{ approved, minMs, maxMs }`:
  - `…0001` aprovado 2–5 s · `…0002` recusado 2–5 s · `…0003` aprovado 30–40 s · `…0004` recusado 30–40 s · outro recusado 2–5 s.
- Atraso real = aleatório em `[minMs, maxMs − 500 ms] × GATEWAY_DELAY_SCALE` (padrão `1`; testes usam `0.01`). A margem de 500 ms garante que a mudança de status *observada* (atraso + polling do worker de 100 ms + requisição) caia dentro da faixa da tabela — ex.: final 0001 sempre confirmado em menos de 5 s.
- **Assíncrono e durável**: o "gateway externo" mantém a fila `gateway_jobs(ticket_id, approved, due_at, processed_at)`. Um worker (`setInterval` 100 ms) pega os vencidos com `FOR UPDATE SKIP LOCKED` e entrega o resultado a `applyGatewayResult` — como um webhook. Restart do app não perde respostas.
- Só os 4 últimos dígitos do cartão são guardados.

## Resultado — `applyGatewayResult(ticketId, approved)` (P03.3)

```sql
UPDATE tickets SET status = $2 WHERE id = $1 AND status = 'pending'
```

O filtro `status = 'pending'` garante que uma resposta tardia não altera ingresso já `cancelled`/`refunded` (base de R11 em F06). Recusa → `declined` libera a vaga automaticamente (R05 conta só pending+confirmed).

## Web

| Método | Rota | Resultado |
|---|---|---|
| GET | `/` | Para cada evento: participante logado vê formulário "Comprar" com campo do cartão; com 0 vagas vê **"Ingressos esgotados"** no lugar; visitante vê "Entre para comprar"; organizador não compra. |
| POST | `/events/:id/purchase` | Participante. Sucesso → 302 `/my-tickets`. `sold_out` → 409 com "Ingressos esgotados". Cartão inválido → 422 "O número do cartão deve ter 16 dígitos". Indisponível → 404. Visitante → 302 `/login`. |
| GET | `/my-tickets` | Tabela: evento, status (rótulo pt-BR), código; ordenada da mais recente. |

Rótulos: `pending` pendente, `confirmed` confirmado, `declined` recusado, `cancelled` cancelado, `refunded` estornado (`src/features/purchases/labels.js`).
