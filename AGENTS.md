# AGENTS.md — porta de entrada dos agentes

Catraca: MVP de venda de ingressos (brief em `proposal.txt`, regras R01–R13). Leia este arquivo inteiro antes de mexer no projeto.

## Comandos

| O quê | Comando | Observações |
|---|---|---|
| Subir tudo (Postgres + app + migrações + seed) | `npm run up` | Só precisa de Docker. App em http://localhost:3000. |
| Derrubar tudo | `npm run down` | Remove containers e rede; mantém o volume do banco. |
| Gates (artefatos + testes) | `npm run gates` | Banco efêmero em projeto compose `catraca-gates` (mude com `GATES_PROJECT=nome` para rodar em várias worktrees ao mesmo tempo); não afeta o ambiente de pé. Tem que passar antes de qualquer commit na `main`. |
| Fluxo do avaliador automatizado (entregue na F07) | `sh scripts/evaluator-flow.sh` | Com o ambiente de pé (`npm run up`); usa tempos reais do gateway (~3 min). |
| Ambiente paralelo (ex.: vários avaliadores) | `COMPOSE_PROJECT_NAME=catraca-x APP_PORT=3101 npm run up` | Mesmas variáveis no `down`. Padrão: projeto `catraca`, porta 3000. |
| Logs | `docker compose logs -f app` | |
| SQL | `docker compose exec db psql -U catraca` | |

Seed (idempotente, roda em toda subida): `org.a@catraca.dev`, `org.b@catraca.dev`, `participante@catraca.dev`, todos com senha `catraca123`. Chave de parceiro: `catraca-parceiro-2026`.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Brief original | `proposal.txt` |
| PRD (features, provê/consome, grafo, waves, critérios, fora de escopo) | `docs/PRD.md` |
| Spec / plano / contrato por feature | `docs/features/FNN-nome/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/features/FNN-nome/evaluations/AAAA-MM-DD-NN.md` |
| Protocolo do avaliador | `docs/evaluator-protocol.md` |
| Estado do projeto (status + relatório mais recente por feature) | `project-state.json` |
| Código | `src/` (`src/features/<feature>/`), migrações em `src/migrations/` |
| Testes | `test/fNN-*.test.js` (`node:test`) |
| Harness | `scripts/` (`up.sh`, `down.sh`, `gates.sh`, `check-artifacts.mjs`, `evaluator-flow.sh`) |

## Regras do projeto

1. **Spec antes de código.** Toda feature tem spec, plano e contrato em `docs/features/` antes de ser implementada. Mudou o comportamento? Atualize a spec e o contrato no mesmo PR.
2. **Quem implementa não avalia.** A avaliação é feita por um agente de contexto vazio (subagente novo ou outra sessão), contra `contract.md`, e gera um relatório **novo** em `evaluations/`. Relatório commitado nunca é editado: reprovou → corrige → nova avaliação → novo arquivo.
3. **Relatório tem**: data, commit avaliado, ferramenta e modelo, veredito por item do contrato com evidência (saída de comando / resposta HTTP).
4. **Estado sempre verdadeiro.** Ao mudar status de feature ou gerar relatório, atualize `project-state.json` (o gate de artefatos confere os caminhos).
5. **Waves do PRD.** Implementar na ordem das waves; W4 (F04, F05, F06) é paralela: uma branch/worktree por feature, integradas por PR.
6. **Regras de negócio que não podem quebrar**:
   - Compra, edição de lotação e cancelamento travam a linha do evento (`SELECT … FOR UPDATE`). Nunca conte vagas fora dessa trava (R07).
   - Resultado do gateway só altera ticket `pending` (`WHERE status = 'pending'`) (R08/R11).
   - Vagas ocupadas = `pending + confirmed`; cancelado → 0 disponíveis (R05).
   - Ticket guarda `price_cents` da compra; receita = soma dos `confirmed` (R03/R12).
   - Área `/organizer/*` sempre via `getOwnedEvent(user.id, id)`; outro dono → 404 sem dados (R13).
   - Mensagens da UI e códigos de erro da API são os do brief, literalmente.
7. **Modo padrão** usa o gateway simulado com atrasos reais (`GATEWAY_DELAY_SCALE=1`). Só testes reduzem a escala.
8. **Página de gestão** é extensível: novas seções entram por `registerManagementSection` (`src/features/events/management.js`), sem editar a view de F02.
9. Sem segredos no repositório além das credenciais de desenvolvimento documentadas.
