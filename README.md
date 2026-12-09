# Catraca

MVP de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups), construído em modo agente a partir do brief da fundadora ([`proposal.txt`](proposal.txt), regras R01–R13): PRD → spec/plano/contrato por feature → implementação por waves (uma paralela) → avaliação independente de cada feature.

## Como rodar

**Pré-requisitos:** Linux ou macOS (no Windows, WSL ou Git Bash), Docker com Compose v2, Git e Node.js LTS. O Node só executa os scripts `npm run`; o produto roda em containers e nenhum `npm install` é necessário.

```sh
git clone https://github.com/rodrigoasweber/catraca && cd catraca
npm run up      # sobe Postgres + app, aplica migrações e seed (pronto quando o comando termina)
npm run down    # derruba tudo o que o up iniciou (containers e rede; o volume do banco fica)
npm run gates   # gate de artefatos + 60 testes automatizados (banco efêmero, isolado do ambiente de pé)
```

Fluxo do avaliador automatizado (passos 2–17 de `proposal.txt`, com os tempos reais do gateway, cerca de 2 min):

```sh
sh scripts/evaluator-flow.sh --full   # sobe, roda os passos 2–16, depois gates, down, checagens e up de novo
sh scripts/evaluator-flow.sh          # só os passos 2–16, contra um ambiente já de pé
```

O modo padrão usa o **gateway de pagamento simulado**, sem nenhuma chave real (`GATEWAY_MODE=simulated`, `GATEWAY_DELAY_SCALE=1`). Só os testes automatizados reduzem o atraso (escala `0.01`).

## Endereços

| | Endereço |
|---|---|
| Produto (`$WEB`) | http://localhost:3000 |
| API de parceiros (`$API`) | http://localhost:3000 (rotas em `/api/partner/...`) |

A porta pode ser trocada com `APP_PORT=3100 npm run up`.

## Credenciais (seed)

| Conta | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante | `participante@catraca.dev` | `catraca123` |
| **Chave de parceiro** (`X-Api-Key`) | `catraca-parceiro-2026` | |

A seed roda a cada subida e é idempotente.

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Brief | [`proposal.txt`](proposal.txt) |
| PRD: features, provê/consome, grafo, waves, critérios (inclusive 14 cross-feature), rastreabilidade R01–R13, fora de escopo | [`docs/PRD.md`](docs/PRD.md) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) ([`CLAUDE.md`](CLAUDE.md) aponta para ele) |
| Protocolo do avaliador independente | [`docs/evaluator-protocol.md`](docs/evaluator-protocol.md) |
| Arquivo de estado do projeto | [`project-state.json`](project-state.json) |
| Harness | [`scripts/`](scripts/): `up.sh`, `down.sh`, `gates.sh`, `check-artifacts.mjs`, `evaluator-flow.{sh,mjs}` |

Cada feature tem uma pasta com spec, plano, contrato e relatórios de avaliação:

| Feature | Wave | Pasta (spec, plano, contrato) | Relatório(s) | PR |
|---|---|---|---|---|
| F01 Plataforma, contas e harness | W1 | [`docs/features/F01-plataforma`](docs/features/F01-plataforma) | [`evaluations/`](docs/features/F01-plataforma/evaluations) | direto na `main` (fundação) |
| F02 Eventos e vagas | W2 | [`docs/features/F02-eventos`](docs/features/F02-eventos) | [`evaluations/`](docs/features/F02-eventos/evaluations) | [#1](https://github.com/rodrigoasweber/catraca/pull/1) |
| F03 Compra, gateway e Meus ingressos | W3 | [`docs/features/F03-compra`](docs/features/F03-compra) | [`evaluations/`](docs/features/F03-compra/evaluations) | [#2](https://github.com/rodrigoasweber/catraca/pull/2) |
| F04 API de parceiros | **W4 ∥** | [`docs/features/F04-api-parceiros`](docs/features/F04-api-parceiros) | [`evaluations/`](docs/features/F04-api-parceiros/evaluations) | [#5](https://github.com/rodrigoasweber/catraca/pull/5) |
| F05 Check-in | **W4 ∥** | [`docs/features/F05-checkin`](docs/features/F05-checkin) | [`evaluations/`](docs/features/F05-checkin/evaluations) | [#4](https://github.com/rodrigoasweber/catraca/pull/4) |
| F06 Cancelamento de evento | **W4 ∥** | [`docs/features/F06-cancelamento`](docs/features/F06-cancelamento) | [`evaluations/`](docs/features/F06-cancelamento/evaluations) | [#3](https://github.com/rodrigoasweber/catraca/pull/3) |
| F07 Painel do evento | W5 | [`docs/features/F07-painel`](docs/features/F07-painel) | [`evaluations/`](docs/features/F07-painel/evaluations) | [#6](https://github.com/rodrigoasweber/catraca/pull/6) |

### Wave paralela (W4): PRs [#3](https://github.com/rodrigoasweber/catraca/pull/3), [#4](https://github.com/rodrigoasweber/catraca/pull/4), [#5](https://github.com/rodrigoasweber/catraca/pull/5)

F04, F05 e F06 foram implementadas ao mesmo tempo por três agentes, cada um na sua **git worktree** e branch (`feature/F04-api-parceiros`, `feature/F05-checkin`, `feature/F06-cancelamento`). Horários dos commits em UTC, conforme a lista de commits de cada PR:

| PR | Primeiro commit | Último commit |
|---|---|---|
| #3 F06 | 02:37:29 | 02:42:10 (merge da `main` para resolver o conflito) |
| #4 F05 | 02:39:35 | 02:40:33 |
| #5 F04 | 02:39:37 | 02:41:43 (merge da `main` para resolver o conflito) |

O primeiro commit de cada PR é anterior ao último commit dos outros dois. Os três PRs conflitaram em `src/app.js`, no registro das features. O PR #4 entrou primeiro; os PRs #5 e #3 resolveram o conflito com um merge da `main` e rodaram os gates de novo (41 e depois 54 testes) antes do próprio merge.

## Decisões

### Stack: Node.js 22 + Express + PostgreSQL 16, HTML renderizado no servidor, tudo em Docker

- A máquina do avaliador tem só Docker, Git e Node LTS. Com tudo em containers, `npm run up` funciona num clone limpo sem instalar nada.
- O produto usa JavaScript puro (ESM), sem build e sem bundler, e só duas dependências (`express`, `pg`). Os testes usam o `node:test` nativo.
- Postgres porque R07 e R11 dependem de transações e travas de linha de verdade.
- As páginas são HTML renderizado no servidor (template strings com escape). As regras ficam todas no servidor, e a interface é testável com `fetch` e formulários, sem navegador.

### R07: a lotação vale sob compras simultâneas

- Toda compra, da vitrine ou da API, passa por uma única função, `purchase()` em [`src/features/purchases/service.js`](src/features/purchases/service.js). Ela roda numa transação que:
  1. trava a linha do evento: `SELECT … FROM events WHERE id = $1 FOR UPDATE`;
  2. conta as vagas ocupadas (`pending + confirmed`);
  3. recusa com `sold_out` se não houver vaga;
  4. senão, insere o ingresso `pending`.
- Compras do mesmo evento entram em fila na trava, então cada uma lê a contagem já com o commit da anterior. As ocupadas nunca passam da lotação.
- A edição de lotação (R03) e o cancelamento (R11) usam a mesma trava, então também se ordenam com as compras.
- **Como isso foi provado:**
  - testes automatizados com 5 rodadas de 30 compras simultâneas no serviço, 30 pela vitrine via HTTP e 3 rodadas pela API;
  - o comando literal do passo 15 (`seq 30 | xargs -P 30 …`), repetido em vários eventos novos, sempre deu `5 202 / 25 409`;
  - os avaliadores independentes da F03, F04 e F07 repetiram a rajada por conta própria.

### Resposta assíncrona do gateway

- O gateway simulado ([`src/features/purchases/gateway.js`](src/features/purchases/gateway.js)) funciona como um sistema externo com fila durável.
- **Na compra:** na mesma transação que cria o ingresso, ele registra em `gateway_jobs` a decisão tirada do final do cartão e o horário da resposta (`due_at`), sorteado na faixa da tabela do brief. A compra responde na hora com o ingresso `pending`.
- **Na resposta:** um worker no processo do app, a cada 100 ms, pega os jobs vencidos com `FOR UPDATE SKIP LOCKED`, um por transação, e entrega o resultado a `applyGatewayResult`, como um webhook.
- `applyGatewayResult` só altera ingresso ainda pendente (`UPDATE tickets … WHERE id = $1 AND status = 'pending'`). Por isso uma resposta que chega depois do cancelamento não muda nada (R11): o cancelamento já passou `pending → cancelled` e `confirmed → refunded` na própria transação.
- Como a fila fica no banco, um restart do app não perde respostas.
- O atraso é sorteado dentro da faixa do brief com uma margem de 500 ms no topo, para que a mudança observada (atraso + polling + requisição) nunca passe do limite (ex.: final 0001 sempre confirmado antes de 5 s). Ele é multiplicado por `GATEWAY_DELAY_SCALE`: `1` no modo padrão, `0.01` só nos testes.

### Avaliação isolada do implementador

- Cada feature foi avaliada por um **subagente novo do Claude Code, de contexto vazio**, que não participou da implementação. Ele recebeu só o repositório público, o commit, o contrato da feature e o [protocolo](docs/evaluator-protocol.md).
- O avaliador faz um clone limpo numa pasta temporária, sobe o ambiente do zero (`down -v` e `up`) e executa cada item do contrato com curl, psql e os gates. Depois escreve um relatório **novo**, com data, commit, ferramenta, modelo e veredito com evidência por item.
- O relatório é commitado sozinho e nunca é editado.
- Os achados fora do contrato voltaram para correção em commits próprios. Exemplos: a checagem de rastreabilidade que não detectava nada (F01), datas inexistentes e estouro de preço (F02), e o encerramento do worker nos testes (F06).
- A implementação da W4 também foi feita por subagentes, um por worktree, sem acesso aos avaliadores.

## Estrutura do código

```
src/
  app.js, server.js, db.js, migrate.js, seed.js, background.js
  migrations/                 001_accounts, 002_events, 003_gateway
  lib/                        html, ids, money, dates
  features/
    accounts/      F01        cadastro, login, sessão, guardas de papel
    events/        F02        eventos, vagas (R05), página de gestão extensível, vitrine
    purchases/     F03        compra (R07), gateway simulado, Meus ingressos
    partner-api/   F04        /api/partner/*
    checkin/       F05        R10
    cancellation/  F06        R11
    dashboard/     F07        R12
test/                         f01…f07 (node:test), helpers.js
```
