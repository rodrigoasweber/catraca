# F05 — Plano

1. `service.js` com a ordem de R10 e `FOR UPDATE`.
2. `routes.js`: seção de check-in + rota POST que re-renderiza a página de gestão com a mensagem (usa o renderizador exportado por F02).
3. Registrar em `src/app.js`.
4. Testes `test/f05-checkin.test.js`: as 5 mensagens na ordem; código de outro evento; minúsculas/espaços; evento cancelado com ticket confirmado; isolamento entre organizadores; ticket comprado pela vitrine e confirmado pelo gateway.
5. Gates verdes; PR para `main`; avaliação independente.
