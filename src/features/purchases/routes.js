import express from 'express';
import { html, sendPage } from '../../lib/html.js';
import { formatDateTime } from '../../lib/dates.js';
import { registerBackground } from '../../background.js';
import { requireRole } from '../accounts/middleware.js';
import { listOnSale } from '../events/service.js';
import { withSeats } from '../events/seats.js';
import { registerShowcaseAction, renderShowcase } from '../events/views.js';
import { startGatewayWorker } from './gateway.js';
import { TICKET_STATUS_LABEL } from './labels.js';
import { applyGatewayResult, listTicketsForUser, purchase, PurchaseError } from './service.js';

export const SOLD_OUT = 'Ingressos esgotados';
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Ação de compra no cartão do evento na vitrine (R07: esgotado substitui a compra). */
function showcaseAction(event, user) {
  if (event.available <= 0) return html`<p class="soldout">${SOLD_OUT}</p>`;
  if (!user) return html`<p><a href="/login">Entre para comprar</a></p>`;
  if (user.role !== 'participant') return '';
  return html`<form method="post" action="/events/${event.id}/purchase">
      <label>Número do cartão (16 dígitos)
        <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" required placeholder="4000000000000001"></label>
      <button type="submit">Comprar ingresso</button>
    </form>`;
}

async function showcaseWithMessage(req, res, status, message) {
  renderShowcase(res, { user: req.user, events: await withSeats(await listOnSale()), status, message });
}

export function register(app) {
  registerShowcaseAction('purchase', showcaseAction);
  registerBackground('gateway-worker', () => startGatewayWorker(applyGatewayResult));

  app.post('/events/:id/purchase', requireRole('participant'), wrap(async (req, res) => {
    try {
      await purchase({
        eventId: req.params.id,
        channel: 'web',
        userId: req.user.id,
        buyerEmail: req.user.email,
        cardNumber: String(req.body?.cardNumber ?? '').trim(),
      });
      res.redirect(302, '/my-tickets');
    } catch (err) {
      if (!(err instanceof PurchaseError)) throw err;
      if (err.code === 'sold_out') return showcaseWithMessage(req, res, 409, { text: SOLD_OUT, cls: 'soldout' });
      if (err.code === 'invalid_request') {
        return showcaseWithMessage(req, res, 422, { text: 'O número do cartão deve ter 16 dígitos', cls: 'error' });
      }
      return showcaseWithMessage(req, res, 404, { text: 'Evento indisponível para compra', cls: 'error' });
    }
  }));

  const r = express.Router(); // guarda requireRole('participant') montado em /my-tickets (F01)
  r.get('/', wrap(async (req, res) => {
    const tickets = await listTicketsForUser(req.user.id);
    const rows = tickets.map((t) => html`<tr data-ticket-id="${t.id}">
        <td>${t.event_name}</td><td>${formatDateTime(t.starts_at)}</td>
        <td data-status="${t.status}">${TICKET_STATUS_LABEL[t.status]}</td>
        <td><code>${t.code}</code></td></tr>`);
    sendPage(res, 200, {
      title: 'Meus ingressos',
      user: req.user,
      body: html`<h1>Meus ingressos</h1>
        <p>Recarregue a página para ver o status atualizado.</p>
        ${tickets.length
          ? html`<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Código</th></tr></thead><tbody>${rows}</tbody></table>`
          : html`<p>Você ainda não comprou ingressos.</p>`}`,
    });
  }));
  app.use('/my-tickets', r);
}
