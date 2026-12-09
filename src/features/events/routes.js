import express from 'express';
import {
  createEvent, EventError, getOwnedEvent, listOnSale, listOwnedEvents, publishEvent, updateEvent,
} from './service.js';
import { withSeats } from './seats.js';
import {
  FLASH, renderManagementPage, renderNewEvent, renderNotFound, renderOrganizerList, renderShowcase,
} from './views.js';

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

export function register(app) {
  const r = express.Router();

  // Vitrine (R02): só publicados e não cancelados.
  app.get('/', wrap(async (req, res) => {
    renderShowcase(res, { user: req.user, events: await withSeats(await listOnSale()) });
  }));

  // Área do organizador — o guarda requireRole('organizer') já está montado em /organizer (F01).
  r.get('/events', wrap(async (req, res) => {
    renderOrganizerList(res, req.user, await withSeats(await listOwnedEvents(req.user.id)));
  }));

  r.get('/events/new', (req, res) => renderNewEvent(res, req.user));

  r.post('/events', wrap(async (req, res) => {
    try {
      const id = await createEvent(req.user.id, req.body ?? {});
      res.redirect(302, `/organizer/events/${id}?flash=created`);
    } catch (err) {
      if (!(err instanceof EventError)) throw err;
      renderNewEvent(res, req.user, { status: err.status, error: err.message, values: req.body });
    }
  }));

  r.get('/events/:id', wrap(async (req, res) => {
    const event = await getOwnedEvent(req.user.id, req.params.id);
    if (!event) return renderNotFound(res, req.user);
    await renderManagementPage(res, { event, user: req.user, flash: FLASH[req.query.flash] });
  }));

  r.post('/events/:id', wrap(async (req, res) => {
    try {
      const ok = await updateEvent(req.user.id, req.params.id, req.body ?? {});
      if (!ok) return renderNotFound(res, req.user);
      res.redirect(302, `/organizer/events/${req.params.id}?flash=saved`);
    } catch (err) {
      if (!(err instanceof EventError)) throw err;
      const event = await getOwnedEvent(req.user.id, req.params.id);
      await renderManagementPage(res, {
        event, user: req.user, status: err.status, error: err.message,
        values: event.status === 'cancelled' ? undefined : req.body,
      });
    }
  }));

  r.post('/events/:id/publish', wrap(async (req, res) => {
    try {
      const ok = await publishEvent(req.user.id, req.params.id);
      if (!ok) return renderNotFound(res, req.user);
      res.redirect(302, `/organizer/events/${req.params.id}?flash=published`);
    } catch (err) {
      if (!(err instanceof EventError)) throw err;
      const event = await getOwnedEvent(req.user.id, req.params.id);
      await renderManagementPage(res, { event, user: req.user, status: err.status, error: err.message });
    }
  }));

  app.use('/organizer', r);
}
