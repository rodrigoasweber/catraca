// F04 — API de parceiros. Contrato fixo em docs/features/F04-api-parceiros/spec.md.
import { createHash, timingSafeEqual } from 'node:crypto';
import express from 'express';
import { EMAIL_RE } from '../accounts/service.js';
import { listOnSale } from '../events/service.js';
import { withSeats } from '../events/seats.js';
import { purchase, getTicket, PurchaseError, CARD_RE } from '../purchases/service.js';
import { toIsoBrt } from '../../lib/dates.js';

const DEFAULT_KEY = 'catraca-parceiro-2026';

// Hash das duas chaves: timingSafeEqual exige buffers do mesmo tamanho e assim não vaza o tamanho da chave.
const digest = (s) => createHash('sha256').update(String(s)).digest();

/** X-Api-Key ausente/errada → 401. Vem antes de qualquer parse de corpo. */
export function requireApiKey(req, res, next) {
  const expected = process.env.PARTNER_API_KEY || DEFAULT_KEY;
  const given = req.get('x-api-key');
  if (typeof given !== 'string' || !timingSafeEqual(digest(given), digest(expected))) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

const ERROR_STATUS = { invalid_request: 422, event_not_available: 404, sold_out: 409 };

const invalid = (res) => res.status(422).json({ error: 'invalid_request' });

/** Express 4 não captura rejeição de promise: encaminha para o handler de erro do router. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function register(app) {
  const router = express.Router();

  router.use(requireApiKey);
  router.use(express.json({ strict: false }));

  router.get('/events', wrap(async (req, res) => {
    const events = await withSeats(await listOnSale());
    res.json(events.map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: toIsoBrt(e.starts_at),
      priceCents: e.price_cents,
      availableSeats: e.available,
    })));
  }));

  router.post('/events/:eventId/purchases', wrap(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid(res);
    const { buyerEmail, cardNumber } = body;
    if (typeof buyerEmail !== 'string' || !EMAIL_RE.test(buyerEmail)) return invalid(res);
    if (typeof cardNumber !== 'string' || !CARD_RE.test(cardNumber)) return invalid(res);
    try {
      const t = await purchase({ eventId: req.params.eventId, channel: 'partner', buyerEmail, cardNumber });
      res.status(202).json({ ticketId: t.ticketId, code: t.code, status: 'pending' });
    } catch (err) {
      if (err instanceof PurchaseError && ERROR_STATUS[err.code]) {
        return res.status(ERROR_STATUS[err.code]).json({ error: err.code });
      }
      throw err;
    }
  }));

  router.get('/tickets/:ticketId', wrap(async (req, res) => {
    const t = await getTicket(req.params.ticketId);
    if (!t) return res.status(404).json({ error: 'ticket_not_found' });
    res.json({ ticketId: t.id, code: t.code, eventId: t.event_id, status: t.status, checkedIn: t.checked_in });
  }));

  router.use((req, res) => res.status(404).json({ error: 'not_found' }));

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    // Erros do parser de corpo (JSON malformado, corpo grande, charset) têm err.type "entity.*".
    if (typeof err?.type === 'string' && err.type.startsWith('entity.') || err?.type === 'charset.unsupported') {
      return invalid(res);
    }
    console.error(err);
    res.status(500).json({ error: 'internal_error' });
  });

  app.use('/api/partner', router);
}
