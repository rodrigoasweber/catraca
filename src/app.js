import express from 'express';
import { loadUser, requireRole } from './features/accounts/middleware.js';
import * as accounts from './features/accounts/routes.js';
import * as events from './features/events/routes.js';
import * as purchases from './features/purchases/routes.js';
import * as checkin from './features/checkin/routes.js';
import * as partnerApi from './features/partner-api/routes.js';
import * as cancellation from './features/cancellation/routes.js';
import * as dashboard from './features/dashboard/routes.js';
import { html, sendPage } from './lib/html.js';

/** Monta o app. Cada feature exporta register(app). */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false }));
  app.use(loadUser);

  accounts.register(app);

  // R13: toda a área de organizador exige papel organizer (visitante → login, participante → 403).
  app.use('/organizer', requireRole('organizer'));
  // "Meus ingressos" é do participante.
  app.use('/my-tickets', requireRole('participant'));

  // --- features (registro em ordem de wave) ---

  events.register(app); // F02 — vitrine, área do organizador, página de gestão
  purchases.register(app); // F03 — compra na vitrine, gateway simulado, Meus ingressos
  checkin.register(app); // F05 — check-in
  partnerApi.register(app); // F04 — API de parceiros
  cancellation.register(app); // F06 — cancelamento
  dashboard.register(app); // F07 — painel do evento

  app.use((req, res) => {
    sendPage(res, 404, { title: 'Não encontrado', user: req.user, body: html`<h1>Página não encontrada</h1>` });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    sendPage(res, 500, { title: 'Erro', user: req.user, body: html`<h1>Erro interno</h1>` });
  });
  return app;
}
