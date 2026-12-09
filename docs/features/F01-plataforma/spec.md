# F01 — Plataforma, contas e harness · Spec

PRD: `docs/PRD.md` §3 F01. Wave W1. Consome: nada. Provê: P01.1–P01.5.

## Decisões técnicas

| Tema | Decisão | Por quê |
|---|---|---|
| Runtime | Node.js 22 (ESM, JavaScript puro) em container | A máquina do avaliador tem Node LTS e Docker; sem build step. |
| Web | Express 4, HTML renderizado no servidor (template strings + `escapeHtml`) | Sem bundler; testável com `fetch` + formulários. |
| Banco | PostgreSQL 16 (container `db`, sem porta exposta no host) | Transações e `SELECT … FOR UPDATE` para R07. |
| Dependências | `express`, `pg` — só isso | Menos superfície. Testes com `node:test`. |
| Senhas | `crypto.scrypt` com salt aleatório (`scrypt$salt$hash`) | Nativo, sem binários. |
| Sessão | Tabela `sessions(token, user_id, expires_at)`, cookie `sid` `HttpOnly; SameSite=Lax`, 7 dias | Sobrevive a restart do app. |
| Migrações | `src/migrations/NNN_nome.sql`, aplicadas em ordem na subida; tabela `schema_migrations` | Cada feature adiciona o seu arquivo. |
| Seed | `src/seed.js`, roda na subida após as migrações, `INSERT … ON CONFLICT (email) DO NOTHING` | Idempotente (F01-C6). |
| Subida | `npm run up` → `scripts/up.sh` → `docker compose up -d --build --wait` | Um comando, nenhuma dependência local além de Docker. |
| Derrubar | `npm run down` → `docker compose down --remove-orphans` (mantém o volume) | Subir de novo mantém dados; seed idempotente. |
| Gates | `npm run gates` → `scripts/gates.sh`: `node scripts/check-artifacts.mjs` + testes em projeto compose isolado `catraca-gates` (DB efêmero), derrubado ao final | Não interfere no ambiente que está de pé. |
| Porta | App em `http://localhost:3000` (`$WEB` = `$API`) | Configurável por `APP_PORT`. |

## Modelo

```sql
users(id text pk, name text, email text unique (lower), password_hash text,
      role text check in ('participant','organizer'), created_at timestamptz)
sessions(token text pk, user_id text fk, expires_at timestamptz)
```

IDs: prefixo + 10 caracteres base32 minúsculos (`usr_…`, `evt_…`, `tkt_…`).

## Rotas

| Método | Rota | Comportamento |
|---|---|---|
| GET | `/health` | `200 {"ok":true}` |
| GET/POST | `/signup` | nome, e-mail, senha (≥ 6). Erros → 422 com mensagem. Sucesso → cria participante, loga, 302 `/`. |
| GET/POST | `/login` | Sucesso → 302 (`/organizer/events` para organizador, `/` para participante). Erro → 401 "E-mail ou senha inválidos". |
| POST | `/logout` | Apaga a sessão, 302 `/`. |

## Guardas (P01.3)

- `loadUser` (global): resolve `req.user` pelo cookie.
- `requireRole(role)`: sem usuário → 302 `/login`; papel diferente → 403 "Acesso negado". `/organizer/*` usa `requireRole('organizer')`.

## Contas da seed

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |

## Extensão

`src/app.js` monta as features: cada feature exporta `register(app)`. A página de gestão (F02) expõe um registro de seções para F05–F07 (ver spec de F02).
