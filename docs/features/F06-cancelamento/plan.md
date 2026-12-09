# F06 — Plano

1. `service.js` com `FOR UPDATE` e update em massa dos tickets.
2. `routes.js`: seção + POST `/cancel`.
3. Registrar em `src/app.js`.
4. Testes `test/f06-cancellation.test.js`: cancelar publicado; rascunho não cancela; confirmed → refunded e pending → cancelled; resposta tardia do gateway (escala de teste) não altera; vitrine/API sem o evento e compra 404; edição/republicação 409; isolamento entre organizadores.
5. Gates verdes; PR para `main`; avaliação independente.
