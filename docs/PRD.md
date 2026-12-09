# PRD — Catraca MVP

Fonte: brief da fundadora (`proposal.txt`, regras R01–R13). Este PRD divide o produto em features, declara o que cada uma **provê** e **consome**, organiza o grafo de dependências em waves e define critérios de aceite — por feature e **cross-feature** (um por aresta do grafo, no mínimo).

## 1. Visão

Catraca vende ingressos para eventos pequenos. Visitantes veem a vitrine; participantes criam conta e compram; organizadores (da seed) criam e operam os próprios eventos; parceiros vendem pela API com chave. O pagamento passa por um gateway externo simulado com resposta assíncrona.

O risco central do produto é a **integração**: lotação sob concorrência (R07), cancelamento que vence a resposta tardia do gateway (R11), painel que não confunde estorno com receita (R12) e check-in que respeita o cancelamento (R10). Por isso cada aresta do grafo tem um critério cross-feature (`X-*`).

## 2. Glossário de status

| Rótulo (UI) | Valor (API) | Quando |
|---|---|---|
| pendente | `pending` | compra criada, aguardando gateway |
| confirmado | `confirmed` | gateway aprovou |
| recusado | `declined` | gateway recusou |
| cancelado | `cancelled` | estava pendente quando o evento foi cancelado |
| estornado | `refunded` | estava confirmado quando o evento foi cancelado |

Check-in não é status: é o campo `checkedIn`. Status do evento: `draft` (rascunho), `published` (publicado), `cancelled` (cancelado).

## 3. Features

### F01 — Plataforma, contas e harness
- **Provê**
  - `P01.1` Ambiente: `docker compose` (Postgres + app), comandos `npm run up | down | gates`, migrações automáticas na subida.
  - `P01.2` Contas: tabela `users` com papéis `participant` e `organizer`; cadastro de participante (nome, e-mail, senha), login e logout; sessão por cookie.
  - `P01.3` Guardas de acesso: `requireLogin`, `requireRole('organizer' | 'participant')` — visitante e participante não entram em `/organizer/*` (R13).
  - `P01.4` Seed idempotente: organizador A, organizador B, participante.
  - `P01.5` Layout HTML compartilhado (`layout()`, `escapeHtml`) e utilitários (`newId`, dinheiro, datas).
- **Consome**: nada.

### F02 — Eventos e vagas
- **Provê**
  - `P02.1` Tabelas `events` e `tickets` (esquema dos ingressos, com `price_cents` gravado na compra).
  - `P02.2` Área do organizador: lista dos próprios eventos, criação, edição, publicação; página de gestão em `/organizer/events/:id` com URL própria (R04), escopada ao dono (R13).
  - `P02.3` Módulo de vagas `seats`: `occupiedSeats` (pendentes + confirmados) e `availableSeats` (lotação − ocupadas; 0 se cancelado) — R05.
  - `P02.4` Consulta `listOnSale()` — eventos publicados e não cancelados (R02) — e vitrine `/` que os lista.
  - `P02.5` Regras de edição: data futura (R01), lotação ≥ vagas ocupadas (R03), evento cancelado não edita (R11).
- **Consome**: `P01.1`, `P01.2`, `P01.3`, `P01.5`.

### F03 — Compra, gateway e "Meus ingressos"
- **Provê**
  - `P03.1` `purchase({ eventId, channel, userId | buyerEmail, cardNumber })`: valida cartão de 16 dígitos, trava o evento (`SELECT … FOR UPDATE`), recusa sem vaga (`sold_out`), cria ingresso `pending` com código único e preço vigente, responde sem esperar o gateway (R05–R07, R09).
  - `P03.2` Gateway simulado assíncrono (fila durável `gateway_jobs` + worker) com a tabela de finais 0001–0004; atraso escalável só por `GATEWAY_DELAY_SCALE` (padrão 1).
  - `P03.3` `applyGatewayResult(ticketId, approved)`: só altera ingresso ainda `pending` (R08; base da garantia de R11).
  - `P03.4` Compra na vitrine (botão + número do cartão), mensagem "Ingressos esgotados" (R07).
  - `P03.5` Página "Meus ingressos" com evento, status (rótulo) e código (R09).
- **Consome**: `P01.2`, `P01.3`, `P01.5`, `P02.1`, `P02.3`, `P02.4`.

### F04 — API de parceiros
- **Provê**: `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` com o contrato fixo do brief; autenticação `X-Api-Key`.
- **Consome**: `P02.3`, `P02.4` (listagem e vagas), `P03.1` (compra), `P03.2` (gateway), `P02.1` (tickets).

### F05 — Check-in
- **Provê**: formulário de check-in na página de gestão; `checkIn(eventId, code)` com a ordem exata de R10; marca `checked_in`.
- **Consome**: `P02.2` (página de gestão escopada), `P02.1` (status do evento), `P03.1`/`P03.3` (ingressos com código e status).

### F06 — Cancelamento de evento
- **Provê**: ação "Cancelar evento" (publicado → cancelado, irreversível) que, na mesma transação, passa `confirmed → refunded` e `pending → cancelled`; bloqueia edição/republicação.
- **Consome**: `P02.2`, `P02.4`, `P02.5` (estado e página do evento), `P03.1`/`P03.3` (ingressos e guarda de status do gateway).

### F07 — Painel do evento
- **Provê**: bloco "Painel" na página de gestão com Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados (R12).
- **Consome**: `P02.2`, `P02.3` (vagas), `P03.1` (preço por ingresso), F04 (vendas da API contam), F05 (`checked_in`), F06 (`refunded`).

## 4. Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F02 --> F04
  F03 --> F04
  F02 --> F05
  F03 --> F05
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

Arestas (provedor → consumidor), cada uma com critério cross-feature:

| Aresta | Critério cross-feature |
|---|---|
| F01 → F02 | X01 |
| F01 → F03 | X02 |
| F02 → F03 | X03 |
| F02 → F04 | X04 |
| F03 → F04 | X05 |
| F02 → F05 | X06 |
| F03 → F05 | X07 |
| F02 → F06 | X08 |
| F03 → F06 | X09 |
| F02 → F07 | X10 |
| F03 → F07 | X11 |
| F04 → F07 | X12 |
| F05 → F07 | X13 |
| F06 → F07 | X14 |

## 5. Waves

| Wave | Features | Modo |
|---|---|---|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| **W4** | **F04, F05, F06** | **paralela** — uma branch/worktree por feature, integradas por PR |
| W5 | F07 | sequencial |

W4 é paralelizável porque F04, F05 e F06 só consomem F02 e F03 e não dependem entre si. Conflitos esperados: registro de rotas em `src/app.js` e seções da página de gestão (`src/features/events/views.js`).

## 6. Critérios de aceite

Formato: `ID — descrição (regras)`. Cada critério está mapeado em pelo menos um contrato (`docs/features/*/contract.md`).

### F01
- **F01-C1** — Em um clone limpo, `npm run up` sobe Postgres e app, aplica migrações e seed, e `GET /` responde 200 em `http://localhost:3000`, sem outro passo.
- **F01-C2** — `npm run down` derruba tudo: nenhum container do projeto e a porta 3000 não responde; `npm run up` de novo funciona, com seed idempotente.
- **F01-C3** — `npm run gates` roda verificações de artefatos e testes automatizados e termina com código 0.
- **F01-C4** — Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado é rejeitado.
- **F01-C5** — Visitante e participante não acessam `/organizer/*` (redireciono para login / 403) (R13).
- **F01-C6** — A seed cria organizador A, organizador B e participante com as credenciais do README; rodar duas vezes não gera erro nem duplicata.
- **F01-C7** — O modo padrão não exige chave de pagamento real (nenhuma variável obrigatória além das do `docker-compose.yml`).

### F02
- **F02-C1** — Organizador cria evento com nome, data/hora, local, lotação (inteiro ≥ 1) e preço (> 0); evento nasce rascunho (R01, R02).
- **F02-C2** — Data de início no passado é rejeitada na criação e na edição (R01).
- **F02-C3** — Rascunho não aparece na vitrine; publicado aparece; cancelado não aparece (R02).
- **F02-C4** — Lotação menor que as vagas ocupadas é rejeitada; maior é aceita (R03, R05).
- **F02-C5** — Cada evento tem página de gestão em `/organizer/events/:id` (R04).
- **F02-C6** — A lista do organizador mostra só os próprios eventos; o endereço direto da página de gestão de outro organizador responde 404 sem nenhum dado do evento (R13).
- **F02-C7** — `availableSeats` = lotação − (pendentes + confirmados), e 0 para evento cancelado (R05).

### F03
- **F03-C1** — Compra na vitrine com cartão de 16 dígitos cria ingresso `pending` e responde sem esperar o gateway (R06).
- **F03-C2** — Cartão fora de 16 dígitos é rejeitado sem criar ingresso.
- **F03-C3** — Final 0001 confirma em 2–5 s; 0002 recusa em 2–5 s; 0003 aprova em 30–40 s; 0004 recusa em 30–40 s; outro final recusa em 2–5 s (R08).
- **F03-C4** — Pendente ocupa vaga; recusa libera a vaga (R05, R06, R08).
- **F03-C5** — Sem vaga, a vitrine mostra "Ingressos esgotados" no lugar da compra e como resposta à tentativa (R07).
- **F03-C6** — Sob 30 compras simultâneas em evento de lotação 5, exatamente 5 são criadas; as vagas ocupadas nunca passam da lotação (R07).
- **F03-C7** — "Meus ingressos" mostra evento, status (rótulo) e código único de cada ingresso do participante (R09).
- **F03-C8** — Ingresso guarda o preço vigente no momento da compra (R03).

### F04
- **F04-C1** — Sem `X-Api-Key` ou com chave inválida, as três rotas respondem 401 `{"error":"unauthorized"}`.
- **F04-C2** — `GET /api/partner/events` lista só publicados e não cancelados com `id, name, startsAt, priceCents, availableSeats` (R02, R05).
- **F04-C3** — `POST …/purchases` válido responde 202 `{ticketId, code, status:"pending"}` (R06).
- **F04-C4** — Erros na ordem: 422 `invalid_request` (campo faltando, e-mail inválido, cartão ≠ 16 dígitos) → 404 `event_not_available` (inexistente, rascunho, cancelado) → 409 `sold_out` (R07).
- **F04-C5** — `GET /api/partner/tickets/:id` responde `{ticketId, code, eventId, status, checkedIn}`; inexistente → 404 `ticket_not_found`.

### F05
- **F05-C1** — Na página de gestão, o código informado gera exatamente uma das mensagens de R10, na ordem: "Ingresso inválido para este evento", "Evento cancelado", "Ingresso não confirmado", "Ingresso já utilizado", "Entrada liberada" (R10).
- **F05-C2** — "Entrada liberada" marca o ingresso como `checkedIn: true`; segunda leitura do mesmo código dá "Ingresso já utilizado" (R10).

### F06
- **F06-C1** — O organizador cancela um evento publicado; o cancelamento é irreversível: sem republicar, sem editar (R11).
- **F06-C2** — Cancelado sai da vitrine e da API e não vende (R02, R11).
- **F06-C3** — Em até 10 s, confirmados viram `refunded` e pendentes viram `cancelled`; resposta do gateway que chegue depois não muda o status (R11).

### F07
- **F07-C1** — O painel mostra Confirmados (inclui check-in), Pendentes, Check-ins, Vagas disponíveis (R05), Receita (soma de `price_cents` dos confirmados) e Estornados (R12).
- **F07-C2** — Receita em reais formatada `R$ 350,00`; estornos nunca somam receita (R12).

### Cross-feature (um por aresta)
- **X01 (F01→F02)** — Organizador da seed, logado pela sessão de F01, acessa `/organizer/events` e cria um evento; participante logado recebe 403 na mesma rota (R13).
- **X02 (F01→F03)** — Participante criado pelo cadastro de F01 compra na vitrine e vê o ingresso em "Meus ingressos"; visitante é mandado ao login ao tentar comprar (R06, R09).
- **X03 (F02→F03)** — Evento publicado em F02 aceita compra; rascunho não; após a compra, `availableSeats` de F02 cai em 1 e a lotação não pode ser reduzida abaixo das ocupadas (R02, R03, R05).
- **X04 (F02→F04)** — Evento rascunho criado em F02 não aparece na listagem da API; publicado aparece com `availableSeats` = lotação e `priceCents` corretos (R02).
- **X05 (F03→F04)** — Compra pela API usa `purchase` de F03: ocupa vaga, passa pelo gateway (0001 → `confirmed` em ≤ 5 s; 0004 → `declined` após 30 s, liberando vaga) e 30 compras simultâneas com lotação 5 dão 5×202 e 25×409 (R05–R08).
- **X06 (F02→F05)** — O check-in só é acessível na página de gestão do dono do evento; código de ingresso de outro evento (mesmo de outro organizador) dá "Ingresso inválido para este evento" (R10, R13).
- **X07 (F03→F05)** — Ingresso comprado (vitrine ou API) e confirmado pelo gateway dá "Entrada liberada"; pendente ou recusado dá "Ingresso não confirmado" (R08, R10).
- **X08 (F02→F06)** — Após cancelar, o evento some da vitrine e da listagem, a página de gestão não oferece edição e POST de edição/publicação é rejeitado (R02, R11).
- **X09 (F03→F06)** — Com um ingresso `pending` (cartão 0003) e um `confirmed`, cancelar leva a `cancelled` e `refunded` em ≤ 10 s; depois da resposta do gateway o pendente continua `cancelled`; compra pela API responde 404 `event_not_available` (R08, R11).
- **X10 (F02→F07)** — Aumentar a lotação em F02 se reflete em "Vagas disponíveis" do painel; painel só aparece para o dono (R03, R05, R12, R13).
- **X11 (F03→F07)** — Mudança de preço depois de uma compra: a receita soma cada ingresso pelo preço vigente na sua compra (ex.: 2×R$100 + 1×R$150 = R$ 350,00) (R03, R12).
- **X12 (F04→F07)** — Compras pela API contam em Confirmados, Pendentes e Receita do painel, como as da vitrine (R12).
- **X13 (F05→F07)** — Após "Entrada liberada", Check-ins sobe 1 e Confirmados não muda (R10, R12).
- **X14 (F06→F07)** — Após cancelar evento com 1 confirmado e 1 pendente, o painel mostra Confirmados 0, Pendentes 0, Vagas 0, Receita R$ 0,00 e Estornados 1 (R11, R12).

### Rastreabilidade das regras

| Regra | Critérios |
|---|---|
| R01 | F02-C1, F02-C2 |
| R02 | F02-C1, F02-C3, F04-C2, F06-C2, X03, X04, X08 |
| R03 | F02-C4, F03-C8, X03, X10, X11 |
| R04 | F02-C5 |
| R05 | F02-C4, F02-C7, F03-C4, F04-C2, X03, X05, X10, F07-C1 |
| R06 | F03-C1, F03-C4, F04-C3, X02, X05 |
| R07 | F03-C5, F03-C6, F04-C4, X05 |
| R08 | F03-C3, F03-C4, X05, X07, X09 |
| R09 | F03-C7, X02 |
| R10 | F05-C1, F05-C2, X06, X07, X13 |
| R11 | F06-C1, F06-C2, F06-C3, X08, X09, X14 |
| R12 | F07-C1, F07-C2, X10, X11, X12, X13, X14 |
| R13 | F01-C5, F02-C6, X01, X06, X10 |

## 7. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto (só seed).
- Mais de um ingresso por compra, mapa de assentos, cancelamento/transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fuso horário configurável: o produto usa horário de Brasília fixo (`-03:00`).
- Recuperação de senha, edição de perfil, paginação, busca.
