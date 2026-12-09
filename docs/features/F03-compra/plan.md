# F03 — Plano

1. Migração `003_gateway.sql` (`gateway_jobs`).
2. `gateway.js`: `decide`, `enqueue(client, …)`, worker com `SKIP LOCKED`, registrado em `background.js`.
3. `service.js`: `purchase` com `FOR UPDATE`, `applyGatewayResult`, `listTicketsForUser`, `PurchaseError`.
4. `labels.js` (rótulos de status), `routes.js` (POST compra, `/my-tickets`), gancho na vitrine de F02.
5. Testes `test/f03-purchase.test.js`: cartão inválido; pending → confirmed/declined por final; atrasos de `decide`; pendente ocupa e recusa libera; esgotado na vitrine; 30 simultâneas × 5 rodadas; preço vigente; "Meus ingressos".
6. Gates verdes; commit; avaliação independente.
