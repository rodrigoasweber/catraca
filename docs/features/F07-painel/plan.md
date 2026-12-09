# F07 — Plano

1. `service.js` (`getDashboard`) com uma query agregada.
2. `routes.js`: registra a seção "Painel".
3. Registrar em `src/app.js`.
4. Testes `test/f07-dashboard.test.js`: cenário do passo 9 (R$ 350,00), check-in incrementa Check-ins, cancelamento (Estornados 1, Receita 0), compras pela API contam, lotação aumentada reflete em vagas, painel invisível para outro organizador.
5. `scripts/evaluator-flow.sh`: automatiza os passos 2–17 do fluxo do avaliador via HTTP (formulários + API), com tempos reais.
6. Gates verdes; avaliação independente (incluindo o fluxo completo em clone limpo da `main`).
