import express from 'express';
import { html } from '../../lib/html.js';
import { registerManagementSection } from '../events/management.js';
import { EventError, getOwnedEvent } from '../events/service.js';
import { renderManagementPage, renderNotFound } from '../events/views.js';
import { cancelEvent } from './service.js';

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const CONFIRM = 'Cancelar este evento? Esta ação é irreversível: ingressos confirmados serão estornados e pendentes cancelados.';

/** Seção "Cancelar evento" da página de gestão: só para evento publicado. */
function cancelSection({ event }) {
  if (event.status !== 'published') return '';
  return html`<section id="cancel" class="card"><h2>Cancelar evento</h2>
      <p class="error">Atenção: o cancelamento é irreversível. O evento sai da vitrine, não pode ser editado nem
        republicado, ingressos confirmados são estornados e pendentes são cancelados.</p>
      <form method="post" action="/organizer/events/${event.id}/cancel" onsubmit="return confirm('${CONFIRM}')">
        <button type="submit">Cancelar evento</button>
      </form></section>`;
}

export function register(app) {
  registerManagementSection({ id: 'cancel', order: 90, render: cancelSection });

  const r = express.Router(); // guarda requireRole('organizer') já montado em /organizer (F01)
  r.post('/events/:id/cancel', wrap(async (req, res) => {
    try {
      const ok = await cancelEvent(req.user.id, req.params.id);
      if (!ok) return renderNotFound(res, req.user);
      res.redirect(302, `/organizer/events/${req.params.id}?flash=cancelled`);
    } catch (err) {
      if (!(err instanceof EventError)) throw err;
      const event = await getOwnedEvent(req.user.id, req.params.id);
      if (!event) return renderNotFound(res, req.user);
      await renderManagementPage(res, { event, user: req.user, status: err.status, error: err.message });
    }
  }));
  app.use('/organizer', r);
}
