# F07 — Painel do evento · Spec

PRD: §3 F07. Wave W5. Consome: P02.2 (página de gestão + `registerManagementSection`), P02.3 (vagas), P03.1 (`price_cents` por ticket), F04 (tickets `channel='partner'`), F05 (`checked_in`), F06 (`refunded`). Provê: seção "Painel".

## `getDashboard(event)` — `src/features/dashboard/service.js`

Uma query agregada sobre `tickets` do evento, sem filtrar canal (vitrine e API contam igual):

| Métrica | Definição (R12) | SQL |
|---|---|---|
| Confirmados | confirmados, inclusive com check-in | `count(*) filter (where status='confirmed')` |
| Pendentes | pendentes | `count(*) filter (where status='pending')` |
| Check-ins | confirmados com check-in | `count(*) filter (where status='confirmed' and checked_in)` |
| Vagas disponíveis | R05 | `availableSeats(event, pending + confirmed)` de F02 (0 se cancelado) |
| Receita | soma do valor pago pelos confirmados, ao preço de cada compra | `coalesce(sum(price_cents) filter (where status='confirmed'), 0)` |
| Estornados | estornados | `count(*) filter (where status='refunded')` |

Estornos nunca entram na receita (filtro por `confirmed`).

## Web — `src/features/dashboard/routes.js`

Seção registrada com `order: 10` (topo da página de gestão):

```html
<section id="dashboard"><h2>Painel</h2>
<dl class="metrics">
  <div data-metric="confirmed"><dt>Confirmados</dt><dd>3</dd></div>
  <div data-metric="pending"><dt>Pendentes</dt><dd>0</dd></div>
  <div data-metric="checkins"><dt>Check-ins</dt><dd>0</dd></div>
  <div data-metric="available"><dt>Vagas disponíveis</dt><dd>0</dd></div>
  <div data-metric="revenue"><dt>Receita</dt><dd>R$ 350,00</dd></div>
  <div data-metric="refunded"><dt>Estornados</dt><dd>0</dd></div>
</dl></section>
```

Escopo pelo dono herdado da página de gestão (F02/R13). Atualiza ao recarregar.

## Integração final

O contrato de F07 inclui o **fluxo do avaliador completo** (`scripts/evaluator-flow.sh`), rodado na `main` a partir de um clone limpo, cobrindo as integrações entre todas as features.
