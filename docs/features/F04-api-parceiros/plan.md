# F04 — Plano

1. `src/features/partner-api/routes.js`: `requireApiKey`, parser JSON com erro → 422, três rotas, 404 JSON.
2. Registrar em `src/app.js` **antes** do `express.urlencoded`/rotas HTML que possam capturar `/api`.
3. Testes `test/f04-partner-api.test.js`: 401 nas três rotas (sem chave/errada); listagem (rascunho fora, publicado dentro, campos exatos); 202 pending; ordem de erros 422/404/409 incl. JSON malformado; ticket 404; compra da API passa pelo gateway (0001 → confirmed); 30 simultâneas → 5×202/25×409.
4. Gates verdes; PR para `main`; avaliação independente.
