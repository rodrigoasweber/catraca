# F01 — Contrato

O avaliador executa os itens abaixo. Quem implementou não avalia.

## Pré-requisitos

- Linux/macOS (ou Git Bash/WSL), Docker com Compose v2, Git, Node.js LTS, `curl`.
- Porta 3000 livre. Partir de um clone limpo do commit avaliado.
- `WEB=http://localhost:3000`.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F01-T1 | Clone limpo; `npm run up`; `curl -s -o /dev/null -w "%{http_code}" $WEB/` | Comando termina com código 0, sem passos extras; `200`. |
| F01-T2 | Login com cada conta da seed (`curl -c jar -d "email=…&password=catraca123" $WEB/login`) | `302` com cookie `sid`; organizador → `Location: /organizer/events`, participante → `/`. |
| F01-T3 | `npm run down`; `docker ps --filter label=com.docker.compose.project=catraca -q`; `curl $WEB/health` | Nenhum container listado; curl falha (conexão recusada). |
| F01-T4 | `npm run up` de novo; login com as três contas; `docker compose exec db psql -U catraca -tc "select count(*) from users where email like '%@catraca.dev'"` | Sobe sem erro; logins funcionam; contagem `3` (seed não duplica). |
| F01-T5 | `npm run gates` | Código 0; saída mostra checagem de artefatos e testes `node:test` com `fail 0`. |
| F01-T6 | `POST /signup` com `name=Ana&email=ana@x.com&password=segredo1`; depois `GET /` com o cookie; `POST /logout` | `302 /`; página mostra "Ana"; após logout, `GET /my-tickets`/`/organizer/events` redireciona para `/login`. |
| F01-T7 | `POST /signup` com o mesmo e-mail | `422` com "E-mail já cadastrado". |
| F01-T8 | Sem login: `GET $WEB/organizer/events` | `302` `Location: /login`. |
| F01-T9 | Logado como participante: `GET $WEB/organizer/events` | `403` "Acesso negado". |
| F01-T10 | Inspecionar `docker-compose.yml` e `.env*`: nenhuma chave de pagamento real; `GATEWAY_MODE` padrão `simulated` | Sobe e funciona sem nenhuma variável externa. |
| F01-T11 | `AGENTS.md` na raiz contém comandos up/down/gates e mapa de artefatos; `CLAUDE.md` aponta para ele | Conteúdo presente. |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F01-C1 | F01-T1 |
| F01-C2 | F01-T3, F01-T4 |
| F01-C3 | F01-T5 |
| F01-C4 | F01-T6, F01-T7 |
| F01-C5 | F01-T8, F01-T9 |
| F01-C6 | F01-T2, F01-T4 |
| F01-C7 | F01-T10 |
| (harness) AGENTS.md | F01-T11 |
