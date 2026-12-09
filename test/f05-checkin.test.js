import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, closePool, Client, SEED, createPublished, waitFor } from './helpers.js';
import { query } from '../src/db.js';
import { purchase } from '../src/features/purchases/service.js';
import { checkIn } from '../src/features/checkin/service.js';

let srv, a, b, p;
before(async () => {
  srv = await startTestServer();
  a = new Client(srv.base); await a.login(SEED.orgA);
  b = new Client(srv.base); await b.login(SEED.orgB);
  p = new Client(srv.base); await p.login(SEED.participant);
});
after(async () => { await srv.close(); await closePool(); });

const ticketBy = async (code) => (await query('SELECT * FROM tickets WHERE code = $1', [code])).rows[0];
const statusOf = async (code) => (await ticketBy(code)).status;

/** Compra pelo canal parceiro (compra real); opcionalmente espera o gateway responder. */
async function buy(eventId, cardNumber, { wait = true } = {}) {
  const { code } = await purchase({ eventId, channel: 'partner', buyerEmail: 'x@example.com', cardNumber });
  if (wait) await waitFor(async () => (await statusOf(code)) !== 'pending');
  return code;
}

/** Compra que fica pendente: adia a resposta do gateway (cartão 0003 = aprovação lenta). */
async function buyPending(eventId) {
  const code = await buy(eventId, '4000000000000003', { wait: false });
  const t = await ticketBy(code);
  await query(`UPDATE gateway_jobs SET due_at = now() + interval '1 hour' WHERE ticket_id = $1`, [t.id]);
  return code;
}

async function postCheckin(client, eventId, code) {
  return client.post(`/organizer/events/${eventId}/checkin`, { form: { code } });
}

function resultOf(r) {
  const m = r.text.match(/<p class="checkin-result" data-result="([^"]+)">([^<]*)<\/p>/);
  return m ? { result: m[1], message: m[2] } : null;
}

async function checkinMsg(client, eventId, code) {
  const r = await postCheckin(client, eventId, code);
  assert.equal(r.status, 200, r.text);
  return resultOf(r)?.message;
}

test('F05: seção de check-in aparece na página de gestão do dono', async () => {
  const id = await createPublished(a, { name: 'Show Check-in' });
  const r = await a.get(`/organizer/events/${id}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /<section id="checkin"/);
  assert.match(r.text, new RegExp(`action="/organizer/events/${id}/checkin"`));
  assert.match(r.text, /name="code"/);
});

test('F05-C1/C2/T1/T2/T4/T9: entrada liberada, depois já utilizado; inválido; checked_in sem mudar status', async () => {
  const id = await createPublished(a);
  const code = await buy(id, '4000000000000001');
  assert.equal(await statusOf(code), 'confirmed');

  const r = await postCheckin(a, id, code);
  assert.equal(r.status, 200);
  assert.deepEqual(resultOf(r), { result: 'ok', message: 'Entrada liberada' });
  // A resposta fica dentro da seção de check-in.
  assert.match(r.text, /<section id="checkin"[^>]*>[\s\S]*class="checkin-result"[\s\S]*<\/section>/);

  const t = await ticketBy(code);
  assert.equal(t.checked_in, true);
  assert.equal(t.status, 'confirmed');

  const r2 = await postCheckin(a, id, code);
  assert.deepEqual(resultOf(r2), { result: 'already_used', message: 'Ingresso já utilizado' });

  assert.equal(await checkinMsg(a, id, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal(await checkinMsg(a, id, ''), 'Ingresso inválido para este evento');
});

test('F05-T3/X07: pendente e recusado dão "Ingresso não confirmado"', async () => {
  const id = await createPublished(a);
  const pending = await buyPending(id);
  const declined = await buy(id, '4000000000000002');
  assert.equal(await statusOf(pending), 'pending');
  assert.equal(await statusOf(declined), 'declined');
  assert.equal(await checkinMsg(a, id, pending), 'Ingresso não confirmado');
  assert.equal(await checkinMsg(a, id, declined), 'Ingresso não confirmado');
  assert.equal((await ticketBy(pending)).checked_in, false);
  assert.equal((await ticketBy(declined)).checked_in, false);
});

test('F05-T5/X06: código de outro evento (mesmo organizador ou outro) é inválido', async () => {
  const e1 = await createPublished(a);
  const e1b = await createPublished(a);
  const e2 = await createPublished(b);
  const sameOrg = await buy(e1b, '4000000000000001');
  const otherOrg = await buy(e2, '4000000000000001');
  assert.equal(await checkinMsg(a, e1, sameOrg), 'Ingresso inválido para este evento');
  assert.equal(await checkinMsg(a, e1, otherOrg), 'Ingresso inválido para este evento');
  assert.equal((await ticketBy(sameOrg)).checked_in, false);
  assert.equal((await ticketBy(otherOrg)).checked_in, false);
});

test('F05-T6: código em minúsculas e com espaços é reconhecido', async () => {
  const id = await createPublished(a);
  const code = await buy(id, '4000000000000001');
  assert.equal(await checkinMsg(a, id, `  ${code.toLowerCase()}  `), 'Entrada liberada');
  assert.equal(await checkinMsg(a, id, ` ${code.toLowerCase()}`), 'Ingresso já utilizado');
});

test('F05-T7: evento cancelado tem prioridade; inexistente continua inválido; campo segue disponível', async () => {
  const id = await createPublished(a);
  const confirmed = await buy(id, '4000000000000001');
  const pending = await buyPending(id);
  await query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);

  const page = await a.get(`/organizer/events/${id}`);
  assert.match(page.text, /<section id="checkin"[\s\S]*name="code"/);

  assert.equal(await checkinMsg(a, id, confirmed), 'Evento cancelado');
  assert.equal(await checkinMsg(a, id, pending), 'Evento cancelado');
  assert.equal(await checkinMsg(a, id, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal((await ticketBy(confirmed)).checked_in, false);
});

test('F05-C1: ordem de R10 — cancelado > não confirmado > já utilizado', async () => {
  const id = await createPublished(a);
  const code = await buy(id, '4000000000000001');
  assert.deepEqual(await checkIn(id, code), { result: 'ok', message: 'Entrada liberada' });
  assert.deepEqual(await checkIn(id, code), { result: 'already_used', message: 'Ingresso já utilizado' });
  // Já utilizado, mas o evento foi cancelado: "Evento cancelado" vem antes.
  await query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  assert.deepEqual(await checkIn(id, code), { result: 'event_cancelled', message: 'Evento cancelado' });
  // Ticket que deixou de ser confirmado (ex.: estornado) em evento ativo → não confirmado, mesmo já usado.
  await query(`UPDATE events SET status = 'published' WHERE id = $1`, [id]);
  await query(`UPDATE tickets SET status = 'declined' WHERE code = $1`, [code]);
  assert.deepEqual(await checkIn(id, code), { result: 'not_confirmed', message: 'Ingresso não confirmado' });
  assert.deepEqual(await checkIn(id, 'NAOEXISTE'), { result: 'invalid', message: 'Ingresso inválido para este evento' });
});

test('F05: check-ins simultâneos do mesmo código liberam só uma entrada', async () => {
  const id = await createPublished(a);
  const code = await buy(id, '4000000000000001');
  const results = await Promise.all(Array.from({ length: 5 }, () => checkIn(id, code)));
  assert.equal(results.filter((r) => r.result === 'ok').length, 1);
  assert.equal(results.filter((r) => r.result === 'already_used').length, 4);
});

test('F05-T8/X06: B recebe 404 sem dados; participante recebe 403; nada é marcado', async () => {
  const id = await createPublished(a, { name: 'Evento Secreto de A' });
  const code = await buy(id, '4000000000000001');

  const rb = await postCheckin(b, id, code);
  assert.equal(rb.status, 404);
  assert.match(rb.text, /Evento não encontrado/);
  assert.doesNotMatch(rb.text, /Evento Secreto de A/);
  assert.equal(resultOf(rb), null);

  const rp = await postCheckin(p, id, code);
  assert.equal(rp.status, 403);
  assert.doesNotMatch(rp.text, /Evento Secreto de A/);

  const rn = await postCheckin(a, 'evt_inexistente', code);
  assert.equal(rn.status, 404);

  assert.equal((await ticketBy(code)).checked_in, false);
  assert.equal(await checkinMsg(a, id, code), 'Entrada liberada');
});

test('X07: ingresso comprado na vitrine e confirmado pelo gateway dá "Entrada liberada"', async () => {
  const id = await createPublished(a, { name: 'Vitrine Check-in' });
  const buyer = new Client(srv.base);
  const s = await buyer.post('/signup', { form: { name: 'Comprador F05', email: 'comprador.f05@example.com', password: 'segredo1' } });
  assert.equal(s.status, 302);
  const r = await buyer.post(`/events/${id}/purchase`, { form: { cardNumber: '4000000000000001' } });
  assert.equal(r.status, 302);
  const { rows } = await query(`SELECT code FROM tickets WHERE event_id = $1 AND channel = 'web'`, [id]);
  assert.equal(rows.length, 1);
  const { code } = rows[0];
  await waitFor(async () => (await statusOf(code)) === 'confirmed');
  assert.match((await buyer.get('/my-tickets')).text, new RegExp(code));
  assert.equal(await checkinMsg(a, id, code), 'Entrada liberada');
});
