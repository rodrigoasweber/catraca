import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestServer, closePool, Client, SEED, createEvent, createPublished, editForm, waitFor, sleep,
} from './helpers.js';
import { query } from '../src/db.js';
import { decide } from '../src/features/purchases/gateway.js';
import { purchase, PurchaseError } from '../src/features/purchases/service.js';
import { startBackground, stopBackground } from '../src/background.js';

let srv, a;
before(async () => {
  srv = await startTestServer();
  a = new Client(srv.base); await a.login(SEED.orgA);
});
after(async () => { await srv.close(); await closePool(); });

let n = 0;
async function newParticipant() {
  n += 1;
  const c = new Client(srv.base);
  const r = await c.post('/signup', { form: { name: `Comprador ${n}`, email: `comprador${n}@example.com`, password: 'segredo1' } });
  assert.equal(r.status, 302);
  return c;
}

async function buy(c, eventId, cardNumber) {
  return c.post(`/events/${eventId}/purchase`, { form: { cardNumber } });
}

async function myTickets(c) {
  const html = (await c.get('/my-tickets')).text;
  return [...html.matchAll(/<tr data-ticket-id="([^"]+)">\s*<td>([^<]*)<\/td><td>[^<]*<\/td>\s*<td data-status="([^"]+)">([^<]*)<\/td>\s*<td><code>([^<]*)<\/code>/g)]
    .map(([, id, event, status, label, code]) => ({ id, event, status, label, code }));
}

const statusOf = async (id) => (await query('SELECT status FROM tickets WHERE id = $1', [id])).rows[0].status;

test('F03-C3: tabela do gateway por final do cartão', () => {
  assert.deepEqual(decide('4000000000000001'), { approved: true, minMs: 2000, maxMs: 5000 });
  assert.deepEqual(decide('4000000000000002'), { approved: false, minMs: 2000, maxMs: 5000 });
  assert.deepEqual(decide('4000000000000003'), { approved: true, minMs: 30000, maxMs: 40000 });
  assert.deepEqual(decide('4000000000000004'), { approved: false, minMs: 30000, maxMs: 40000 });
  assert.deepEqual(decide('4000000000009999'), { approved: false, minMs: 2000, maxMs: 5000 });
});

test('F03-C1/C7/X02: compra na vitrine nasce pendente, confirma e aparece em Meus ingressos', async () => {
  const id = await createPublished(a, { name: 'Jazz no Porão', capacity: '2' });
  const p = await newParticipant();
  const t0 = Date.now();
  const r = await buy(p, id, '4000000000000001');
  assert.equal(r.status, 302);
  assert.equal(r.location, '/my-tickets');
  assert.ok(Date.now() - t0 < 1000, 'responde sem esperar o gateway');
  const [t] = await myTickets(p);
  assert.equal(t.event, 'Jazz no Porão');
  assert.equal(t.label, 'pendente');
  assert.match(t.code, /^[A-Z2-9]{8}$/);
  await waitFor(async () => (await myTickets(p))[0].status === 'confirmed');
  const [t2] = await myTickets(p);
  assert.equal(t2.label, 'confirmado');
  assert.equal(t2.code, t.code);
});

test('F03-C2: cartão fora de 16 dígitos é rejeitado sem criar ingresso', async () => {
  const id = await createPublished(a);
  const p = await newParticipant();
  for (const card of ['123', '40000000000000011', '4000-0000-0000-01', '']) {
    const r = await buy(p, id, card);
    assert.equal(r.status, 422, card);
    assert.match(r.text, /O número do cartão deve ter 16 dígitos/);
  }
  assert.equal((await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [id])).rows[0].n, 0);
});

test('F03-C3/C4: pendente ocupa vaga; recusa libera; aprovação lenta confirma', async () => {
  const id = await createPublished(a, { capacity: '3' });
  const r4 = await purchase({ eventId: id, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000000004' });
  const r2 = await purchase({ eventId: id, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000000002' });
  const r3 = await purchase({ eventId: id, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000000003' });
  assert.equal(r4.status, 'pending');
  let home = (await new Client(srv.base).get('/')).text;
  assert.match(home, new RegExp(`data-event-id="${id}"[\\s\\S]*?Vagas disponíveis: 0`));
  await waitFor(async () => (await statusOf(r2.ticketId)) === 'declined');
  assert.equal(await statusOf(r4.ticketId), 'pending', 'final 0004 é lento');
  await waitFor(async () => (await statusOf(r4.ticketId)) === 'declined');
  await waitFor(async () => (await statusOf(r3.ticketId)) === 'confirmed');
  home = (await new Client(srv.base).get('/')).text;
  assert.match(home, new RegExp(`data-event-id="${id}"[\\s\\S]*?Vagas disponíveis: 2`));
  const r9 = await purchase({ eventId: id, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000009999' });
  await waitFor(async () => (await statusOf(r9.ticketId)) === 'declined');
});

test('F03-C5/X03: esgotado na vitrine e como resposta à tentativa (R07)', async () => {
  const id = await createPublished(a, { name: 'Lotado', capacity: '1' });
  const p1 = await newParticipant();
  const p2 = await newParticipant();
  assert.equal((await buy(p1, id, '4000000000000001')).status, 302);
  const home = (await p2.get('/')).text;
  const card = home.match(new RegExp(`<article class="card" data-event-id="${id}">[\\s\\S]*?</article>`))[0];
  assert.match(card, /Ingressos esgotados/);
  assert.doesNotMatch(card, /Comprar ingresso/);
  const r = await buy(p2, id, '4000000000000001');
  assert.equal(r.status, 409);
  assert.match(r.text, /Ingressos esgotados/);
  assert.equal((await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [id])).rows[0].n, 1);
});

test('F03-C6: 30 compras simultâneas, lotação 5 — exatamente 5 (repetido em 5 eventos)', async () => {
  for (let round = 0; round < 5; round++) {
    const id = await createPublished(a, { capacity: '5' });
    const results = await Promise.allSettled(Array.from({ length: 30 }, (_, i) =>
      purchase({ eventId: id, channel: 'partner', buyerEmail: `carga${i}@example.com`, cardNumber: '4000000000000001' })));
    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const soldOut = results.filter((r) => r.status === 'rejected' && r.reason instanceof PurchaseError && r.reason.code === 'sold_out').length;
    assert.equal(ok, 5, `rodada ${round}`);
    assert.equal(soldOut, 25, `rodada ${round}`);
    const { rows } = await query(`SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`, [id]);
    assert.equal(rows[0].n, 5);
  }
});

test('F03-C6: 30 compras simultâneas pela vitrine (HTTP) respeitam a lotação', async () => {
  const id = await createPublished(a, { capacity: '5' });
  const buyers = [];
  for (let i = 0; i < 30; i++) buyers.push(await newParticipant());
  const res = await Promise.all(buyers.map((p) => buy(p, id, '4000000000000001')));
  assert.equal(res.filter((r) => r.status === 302).length, 5);
  assert.equal(res.filter((r) => r.status === 409).length, 25);
});

test('F03-C8/X03: ingresso guarda o preço vigente; lotação não cai abaixo das ocupadas', async () => {
  const id = await createPublished(a, { capacity: '2', price: '100,00' });
  const p = await newParticipant();
  await buy(p, id, '4000000000000001');
  assert.equal((await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '2', price: '150,00' }) })).status, 302);
  await buy(p, id, '4000000000000001');
  const { rows } = await query('SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at', [id]);
  assert.deepEqual(rows.map((r) => r.price_cents), [10000, 15000]);
  const low = await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '1', price: '150,00' }) });
  assert.equal(low.status, 422);
  assert.match(low.text, /vagas ocupadas \(2\)/);
  assert.equal((await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '3', price: '150,00' }) })).status, 302);
});

test('X02/X03: visitante vai ao login; rascunho não vende; organizador não compra', async () => {
  const draft = await createEvent(a);
  const pub = await createPublished(a, { name: 'Publicado XPTO' });
  const visitor = new Client(srv.base);
  const v = await buy(visitor, pub, '4000000000000001');
  assert.equal(v.status, 302);
  assert.equal(v.location, '/login');
  assert.match((await visitor.get('/')).text, /Entre para comprar/);
  const p = await newParticipant();
  assert.equal((await buy(p, draft, '4000000000000001')).status, 404);
  assert.equal((await buy(p, 'evt_inexistente', '4000000000000001')).status, 404);
  assert.equal((await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [draft])).rows[0].n, 0);
  const home = (await a.get('/')).text;
  assert.match(home, /Publicado XPTO/);
  assert.doesNotMatch(home, /Comprar ingresso/);
  assert.equal((await buy(a, pub, '4000000000000001')).status, 403);
});

test('F03-C7: códigos únicos', async () => {
  const { rows } = await query('SELECT count(*) AS total, count(DISTINCT code) AS distintos FROM tickets');
  assert.equal(rows[0].total, rows[0].distintos);
});

test('F03-C3: fila do gateway é durável (worker parado e retomado)', async () => {
  const id = await createPublished(a);
  stopBackground();
  const r = await purchase({ eventId: id, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: '4000000000000001' });
  await sleep(150);
  assert.equal(await statusOf(r.ticketId), 'pending');
  startBackground();
  await waitFor(async () => (await statusOf(r.ticketId)) === 'confirmed');
});
