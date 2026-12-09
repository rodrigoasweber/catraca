# F02 — Eventos e vagas · Spec

PRD: §3 F02. Wave W2. Consome: P01.1 (db/migrações), P01.2/P01.3 (sessão, `requireRole`), P01.5 (layout, ids, dinheiro, datas). Provê: P02.1–P02.5.

## Modelo (`src/migrations/002_events.sql`)

```sql
events(id text pk 'evt_…', organizer_id text fk users, name text, starts_at timestamptz,
       venue text, capacity int check (capacity >= 1), price_cents int check (price_cents > 0),
       status text check in ('draft','published','cancelled') default 'draft',
       created_at, published_at, cancelled_at)
tickets(id text pk 'tkt_…', event_id text fk events, code text unique, status text check in
        ('pending','confirmed','declined','cancelled','refunded'), checked_in bool default false,
        price_cents int  -- preço vigente na compra (R03/R12)
        channel text check in ('web','partner'), user_id text null fk users, buyer_email text,
        card_last4 text, created_at, updated_at)
index tickets(event_id, status)
```

`tickets` é criada aqui (inventário de vagas) e preenchida por F03.

## Módulos

- `src/features/events/service.js`
  - `createEvent(organizerId, input)` → valida e insere `draft`.
  - `updateEvent(organizerId, id, input)` → em transação: `SELECT … FOR UPDATE` no evento; rejeita cancelado (R11); data futura (R01); `capacity >= occupiedSeats` (R03). Preço novo só afeta compras futuras porque o ticket guarda `price_cents`.
  - `publishEvent(organizerId, id)` → só `draft → published`.
  - `getOwnedEvent(organizerId, id)` → `null` se não existe **ou** é de outro organizador (R13: mesma resposta 404, sem dados).
  - `listOwnedEvents(organizerId)`, `listOnSale()` (`status = 'published'`, ordenado por data).
  - Erros de validação: `EventError(message)`.
- `src/features/events/seats.js` (R05)
  - `occupiedSeats(client, eventId)` = `count(*) where status in ('pending','confirmed')`.
  - `availableSeats(event, occupied)` = `status = 'cancelled' ? 0 : max(0, capacity - occupied)`.
  - `withSeats(events)` → anexa `occupied`/`available` a uma lista com uma única query agregada.
- `src/features/events/views.js` — formulários, lista e página de gestão.
- `src/features/events/management.js` — **registro de seções** da página de gestão: `registerManagementSection({ id, order, render(ctx) })`, onde `ctx = { event, user, flash }`. F05 (check-in), F06 (cancelar) e F07 (painel) se registram sem editar a view de F02.

## Validação de entrada (R01)

| Campo | Regra | Mensagem |
|---|---|---|
| name, venue | não vazio | "Informe o nome" / "Informe o local" |
| startsAt | `datetime-local` (horário de Brasília) ou ISO com offset; data de calendário válida; > agora | "Informe a data e hora de início" / "A data de início precisa estar no futuro" |
| capacity | inteiro ≥ 1 | "A lotação deve ser um número inteiro maior ou igual a 1" |
| price | reais (`100`, `100,00`, `150.50`) > 0 e ≤ R$ 1.000.000,00 | "Preço inválido: use reais, ex.: 100,00" / "O preço deve ser maior que zero" / "O preço máximo é R$ 1.000.000,00" |
| capacity (edição) | ≥ vagas ocupadas | "A lotação não pode ser menor que as vagas ocupadas (N)" |

## Rotas (todas sob `/organizer`, protegidas por F01)

| Método | Rota | Resultado |
|---|---|---|
| GET | `/organizer/events` | Lista só os eventos do organizador logado. |
| GET | `/organizer/events/new` | Formulário. |
| POST | `/organizer/events` | 302 → `/organizer/events/:id`; erro → 422 com a mensagem. |
| GET | `/organizer/events/:id` | Página de gestão (R04): dados, formulário de edição (ausente se cancelado), "Publicar" (se rascunho) e seções registradas. Outro dono/inexistente → 404 "Evento não encontrado". |
| POST | `/organizer/events/:id` | Edita. 302 com aviso ou 422 com erro. Cancelado → 409 "Evento cancelado não pode ser editado". |
| POST | `/organizer/events/:id/publish` | Só rascunho. Cancelado → 409. |

## Vitrine

`GET /` lista `listOnSale()` com nome, data, local, preço e vagas disponíveis, cada cartão com `data-event-id`. F03 acrescenta o formulário de compra por meio de `registerShowcaseAction(fn)` exportado por `views.js`.
