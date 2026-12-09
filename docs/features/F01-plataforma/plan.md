# F01 — Plano

1. Esqueleto: `package.json` (scripts `up`, `down`, `gates`, `test`), `Dockerfile`, `docker-compose.yml` (db com healthcheck + app com healthcheck em `/health`), `.gitattributes` (LF).
2. `src/db.js` (pool + `tx()`), `src/migrate.js`, `src/migrations/001_accounts.sql`.
3. `src/lib/`: `html.js` (`layout`, `escapeHtml`), `ids.js`, `money.js`, `dates.js`.
4. Contas: `src/features/accounts/` — hash scrypt, sessões, `loadUser`, `requireRole`, rotas signup/login/logout.
5. `src/seed.js` idempotente; `src/server.js` (migra → seed → listen).
6. Harness: `scripts/up.sh`, `down.sh`, `gates.sh`, `docker-compose.gates.yml`, `scripts/check-artifacts.mjs`.
7. Testes `test/f01-accounts.test.js` (signup, login/logout, duplicado, guardas, seed idempotente).
8. `AGENTS.md`, `CLAUDE.md` → AGENTS.md, README inicial.
9. Gates verdes; commit; avaliação independente.
