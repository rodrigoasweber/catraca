import { html } from '../../lib/html.js';
import { getOwnedEvent } from '../events/service.js';
import { registerManagementSection } from '../events/management.js';
import { renderManagementPage, renderNotFound } from '../events/views.js';
import { checkIn } from './service.js';

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** Seção "Check-in" da página de gestão. Continua disponível em evento cancelado (R10). */
function renderSection({ event, results }) {
  const r = results?.checkin;
  return html`<section id="checkin" class="card"><h2>Check-in</h2>
    ${r ? html`<p class="checkin-result" data-result="${r.result}">${r.message}</p>` : ''}
    <form method="post" action="/organizer/events/${event.id}/checkin">
      <label>Código do ingresso <input name="code" autocomplete="off" required></label>
      <button type="submit">Validar entrada</button>
    </form></section>`;
}

export function register(app) {
  registerManagementSection({ id: 'checkin', order: 20, render: renderSection });

  // Sob /organizer: requireRole('organizer') já aplicado (F01). R13: só o dono.
  app.post('/organizer/events/:id/checkin', wrap(async (req, res) => {
    const event = await getOwnedEvent(req.user.id, req.params.id);
    if (!event) return renderNotFound(res, req.user);
    const checkin = await checkIn(event.id, req.body?.code);
    const fresh = (await getOwnedEvent(req.user.id, event.id)) ?? event;
    await renderManagementPage(res, { event: fresh, user: req.user, results: { checkin } });
  }));
}
