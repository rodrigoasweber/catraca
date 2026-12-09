# F02 — Plano

1. Migração `002_events.sql` (events + tickets + índices).
2. `seats.js` (occupied/available, versão agregada para listas).
3. `service.js`: validação, create/update/publish, `getOwnedEvent`, `listOwnedEvents`, `listOnSale`; `updateEvent` com `FOR UPDATE`.
4. `management.js`: registro de seções da página de gestão.
5. `views.js` + `routes.js`: lista, novo, gestão, editar, publicar; vitrine `/` com gancho para ações por evento.
6. Registrar em `src/app.js`.
7. Testes `test/f02-events.test.js`: criação/validação, data passada (criar e editar), vitrine rascunho/publicado/cancelado, lotação vs ocupadas (com tickets inseridos direto no banco), isolamento entre organizadores, `availableSeats`.
8. Gates verdes; commit; avaliação independente.
