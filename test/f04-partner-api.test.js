import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestServer, closePool, Client, SEED, PARTNER_KEY, createEvent, createPublished, waitFor,
} from './helpers.js';
import { query } from '../src/db.js';

let srv, a;
before(async () => {
  srv = await startTestServer();
  a = new Client(srv.base); await a.login(SEED.orgA);
});
after(async () => { await srv.close(); await closePool(); });

/** Chamada crua à API (sem cookies), com a chave do parceiro por padrão. */
async function api(method, path, { key = PARTNER_KEY, body, raw, contentType = 'application/json' } = {}) {
  const headers = {};
  if (key !== null) headers['x-api-key'] = key;
  let payload;
  if (raw !== undefined) { headers['content-type'] = contentType; payload = raw; } else if (body !== undefined) {
    headers['content-type'] = contentType; payload = JSON.stringify(body);
  }
  const res = await fetch(srv.base + path, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* não-JSON */ }
  return { status: res.status, text, json, type: res.headers.get('content-type') };
}

const VALID = { buyerEmail: 'parceiro@example.com', cardNumber: '4000000000000001' };
const buyApi = (eventId, body = VALID) => api('POST', `/api/partner/events/${eventId}/purchases`, { body });
const listing = async () => (await api('GET', '/api/partner/events')).json;
const seatsOf = async (id) => (await listing()).find((e) => e.id === id)?.availableSeats;
const ticket = (id) => api('GET', `/api/partner/tickets/${id}`);

test('F04-C1/T1: sem chave ou com chave errada → 401 {"error":"unauthorized"} nas três rotas', async () => {
  const id = await createPublished(a);
  const calls = [
    ['GET', '/api/partner/events'],
    ['POST', `/api/partner/events/${id}/purchases`],
    ['GET', '/api/partner/tickets/tkt_qualquer'],
  ];
  for (const [method, path] of calls) {
    for (const key of [null, 'errada', '', PARTNER_KEY + 'x']) {
      const r = await api(method, path, { key, raw: method === 'POST' ? '{malformado' : undefined });
      assert.equal(r.status, 401, `${method} ${path} key=${key}`);
      assert.equal(r.text, '{"error":"unauthorized"}');
      assert.match(r.type, /application\/json/);
    }
  }
  // Nada foi comprado sem chave.
  assert.equal((await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [id])).rows[0].n, 0);
});

test('F04-C2/T2/T3/X04: lista só publicados, com campos exatos e startsAt ISO com offset', async () => {
  const id = await createEvent(a, { name: 'Rascunho API', capacity: '2', price: '100,00', startsAt: '2027-03-10T21:00' });
  const r0 = await api('GET', '/api/partner/events');
  assert.equal(r0.status, 200);
  assert.ok(Array.isArray(r0.json));
  assert.equal(r0.json.find((e) => e.id === id), undefined, 'rascunho não aparece');

  const r = await a.post(`/organizer/events/${id}/publish`);
  assert.equal(r.status, 302);
  const e = (await listing()).find((x) => x.id === id);
  assert.deepEqual(e, { id, name: 'Rascunho API', startsAt: '2027-03-10T21:00:00-03:00', priceCents: 10000, availableSeats: 2 });
  assert.deepEqual(Object.keys(e).sort(), ['availableSeats', 'id', 'name', 'priceCents', 'startsAt']);

  // Cancelado (F06) também não está à venda — simulado direto no banco.
  const c = await createPublished(a, { name: 'Cancelado API' });
  await query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [c]);
  assert.equal((await listing()).find((x) => x.id === c), undefined);
});

test('F04-C3/T4/T6/X05: compra válida → 202 pending, ocupa vaga e confirma pelo gateway', async () => {
  const id = await createPublished(a, { capacity: '2' });
  const r = await buyApi(id);
  assert.equal(r.status, 202);
  assert.deepEqual(Object.keys(r.json).sort(), ['code', 'status', 'ticketId']);
  assert.equal(r.json.status, 'pending');
  assert.match(r.json.ticketId, /^tkt_/);
  assert.match(r.json.code, /^[A-Z2-9]{8}$/);
  assert.equal(await seatsOf(id), 1);

  const row = (await query('SELECT channel, buyer_email, price_cents FROM tickets WHERE id = $1', [r.json.ticketId])).rows[0];
  assert.deepEqual(row, { channel: 'partner', buyer_email: 'parceiro@example.com', price_cents: 10000 });

  await waitFor(async () => (await ticket(r.json.ticketId)).json.status === 'confirmed');
  const t = await ticket(r.json.ticketId);
  assert.equal(t.status, 200);
  assert.deepEqual(t.json, { ticketId: r.json.ticketId, code: r.json.code, eventId: id, status: 'confirmed', checkedIn: false });
});

test('F04-C5/T5/X05: cartão 0004 fica pending e depois declined, liberando a vaga', async () => {
  const id = await createPublished(a, { capacity: '2' });
  const r = await buyApi(id, { buyerEmail: 't2@example.com', cardNumber: '4000000000000004' });
  assert.equal(r.status, 202);
  const t0 = await ticket(r.json.ticketId);
  assert.deepEqual(t0.json, { ticketId: r.json.ticketId, code: r.json.code, eventId: id, status: 'pending', checkedIn: false });
  assert.equal(await seatsOf(id), 1);
  await waitFor(async () => (await ticket(r.json.ticketId)).json.status === 'declined', { timeout: 5000 });
  assert.equal(await seatsOf(id), 2);
});

test('F04-C4/T7: ordem de erros 422 → 404 → 409', async () => {
  const pub = await createPublished(a, { capacity: '1' });
  const draft = await createEvent(a);
  const cancelled = await createPublished(a);
  await query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [cancelled]);
  const missing = 'evt_naoexiste';

  const expect = async (r, status, error, label) => {
    assert.equal(r.status, status, label);
    assert.equal(r.text, JSON.stringify({ error }), label);
  };
  const post = (id, opts) => api('POST', `/api/partner/events/${id}/purchases`, opts);

  // 422 antes de 404: corpo inválido em evento inexistente.
  for (const [label, body] of [
    ['cartão 123', { buyerEmail: 'ok@example.com', cardNumber: '123' }],
    ['cartão 17 dígitos', { buyerEmail: 'ok@example.com', cardNumber: '40000000000000011' }],
    ['cartão com traços', { buyerEmail: 'ok@example.com', cardNumber: '4000-0000-0000-01' }],
    ['cartão numérico', { buyerEmail: 'ok@example.com', cardNumber: 4000000000000001 }],
    ['sem buyerEmail', { cardNumber: '4000000000000001' }],
    ['sem cardNumber', { buyerEmail: 'ok@example.com' }],
    ['e-mail x', { buyerEmail: 'x', cardNumber: '4000000000000001' }],
    ['e-mail não string', { buyerEmail: ['a@b.co'], cardNumber: '4000000000000001' }],
    ['corpo array', [VALID]],
    ['corpo número', 123],
    ['corpo null', null],
  ]) {
    await expect(await post(missing, { body }), 422, 'invalid_request', label);
    await expect(await post(pub, { body }), 422, 'invalid_request', label + ' (publicado)');
  }
  await expect(await post(missing, { raw: '{"buyerEmail": "a@b.co",' }), 422, 'invalid_request', 'JSON malformado');
  await expect(await post(pub, { raw: 'não é json' }), 422, 'invalid_request', 'JSON malformado (publicado)');
  await expect(await post(pub, {}), 422, 'invalid_request', 'sem corpo');

  // 404 antes de 409.
  for (const id of [missing, draft, cancelled]) {
    await expect(await post(id, { body: VALID }), 404, 'event_not_available', id);
  }
  // 409 em evento esgotado.
  assert.equal((await post(pub, { body: VALID })).status, 202);
  await expect(await post(pub, { body: VALID }), 409, 'sold_out', 'esgotado');
  // Corpo inválido em evento esgotado continua 422.
  await expect(await post(pub, { body: { buyerEmail: 'x', cardNumber: '1' } }), 422, 'invalid_request', 'inválido esgotado');
  assert.equal((await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [pub])).rows[0].n, 1);
});

test('F04-C5/T8: ticket inexistente → 404 ticket_not_found; rota desconhecida → 404 JSON', async () => {
  const r = await ticket('tkt_naoexiste');
  assert.equal(r.status, 404);
  assert.equal(r.text, '{"error":"ticket_not_found"}');
  const u = await api('GET', '/api/partner/nada');
  assert.equal(u.status, 404);
  assert.match(u.type, /application\/json/);
  assert.equal(u.text, '{"error":"not_found"}');
});

test('F04-C4/T9/X05: 30 compras simultâneas via HTTP, lotação 5 → 5×202 e 25×409 (3 rodadas)', async () => {
  for (let round = 1; round <= 3; round++) {
    const id = await createPublished(a, { name: `Concorrência ${round}`, capacity: '5' });
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) =>
      buyApi(id, { buyerEmail: `c${round}-${i}@example.com`, cardNumber: '4000000000000003' })));
    const count = (s) => results.filter((r) => r.status === s).length;
    assert.equal(count(202), 5, `rodada ${round}: 202`);
    assert.equal(count(409), 25, `rodada ${round}: 409`);
    for (const r of results.filter((x) => x.status === 409)) assert.equal(r.text, '{"error":"sold_out"}');
    const { n } = (await query(
      `SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`, [id])).rows[0];
    assert.equal(n, 5);
    assert.equal(await seatsOf(id), 0);
  }
});

test('F04-C5/T10: ticket comprado na vitrine é consultável pela API', async () => {
  const id = await createPublished(a, { capacity: '3' });
  const p = new Client(srv.base);
  assert.equal((await p.post('/signup', { form: { name: 'Vitrine', email: 'vitrine-f04@example.com', password: 'segredo1' } })).status, 302);
  assert.equal((await p.post(`/events/${id}/purchase`, { form: { cardNumber: '4000000000000001' } })).status, 302);
  const row = (await query('SELECT id, code FROM tickets WHERE event_id = $1', [id])).rows[0];
  const t0 = await ticket(row.id);
  assert.equal(t0.status, 200);
  assert.equal(t0.json.ticketId, row.id);
  assert.equal(t0.json.code, row.code);
  assert.equal(t0.json.eventId, id);
  assert.ok(['pending', 'confirmed'].includes(t0.json.status));
  assert.equal(t0.json.checkedIn, false);
  await waitFor(async () => (await ticket(row.id)).json.status === 'confirmed');
});
