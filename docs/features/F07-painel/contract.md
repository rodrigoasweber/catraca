# F07 — Contrato

## Pré-requisitos

- Clone limpo da `main` no commit avaliado; `npm run up`; `WEB=API=http://localhost:3000`; `KEY=catraca-parceiro-2026`.
- Sessões de A e B; participante novo via signup.
- Leitura do painel: `curl -b a.jar $WEB/organizer/events/<id>` e extrair `data-metric="…"` → `<dd>`.

## Itens

| Item | Verificação | Esperado |
|---|---|---|
| F07-T1 | Cenário do passo 9: E1 lotação 2 a R$ 100; C1 (vitrine, 0001) confirmado; T2 (API, 0004) recusado; T3 (API, 0001) confirmado; preço → R$ 150 e lotação → 3; T4 (API, 0001) confirmado | Painel: Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00, Estornados 0. |
| F07-T2 | Logo após uma compra pela API com final 0003 em evento de teste | Pendentes 1 e Vagas disponíveis reduzidas em 1. |
| F07-T3 | Check-in de C1 (Entrada liberada) | Check-ins 1; Confirmados continua 3. |
| F07-T4 | E3 com 1 confirmado e 1 pendente cancelado (passos 12–14) | Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 0,00, Estornados 1. |
| F07-T5 | Aumentar lotação de E1 de 3 para 4 | Vagas disponíveis 1 no painel. |
| F07-T6 | Como B, página de gestão de E1 | `404`, sem nenhum número do painel de E1. |
| F07-T7 | 30 compras simultâneas pela API em E4 (lotação 5), esperar 10 s | Painel: Confirmados 5, Vagas disponíveis 0. |
| F07-T8 | `scripts/evaluator-flow.sh` contra o ambiente de pé (clone limpo da `main`) | Todos os passos 2–17 `OK`; código de saída 0. |
| F07-T9 | `npm run gates` | Passa; `test/f07-dashboard.test.js` cobre T1–T7. |

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F07-C1 | F07-T1, F07-T2, F07-T3, F07-T4, F07-T7 |
| F07-C2 | F07-T1, F07-T4 |
| X10 (F02→F07) | F07-T5, F07-T6 |
| X11 (F03→F07) | F07-T1 |
| X12 (F04→F07) | F07-T1, F07-T2, F07-T7 |
| X13 (F05→F07) | F07-T3 |
| X14 (F06→F07) | F07-T4 |
| Integração (fluxo do avaliador) | F07-T8 |
