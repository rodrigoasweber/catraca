import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestServer, closePool, Client, SEED, PARTNER_KEY, createPublished, editForm, waitFor,
} from './helpers.js';
import { query } from '../src/db.js';

let srv, a, b;
before(async () => {
  srv = await startTestServer();
  a = new Client(srv.base); await a.login(SEED.orgA);
  b = new Client(srv.base); await b.login(SEED.orgB);
});
after(async () => { await srv.close(); await closePool(); });

async function apiBuy(eventId, cardNumber, buyerEmail = 'api@example.com') {
  const res = await fetch(`${srv.base}/api/partner/events/${eventId}/purchases`, {
    method: 'POST',
    headers: { 'X-Api-Key': PARTNER_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ buyerEmail, cardNumber }),
  });
  return { status: res.status, body: await res.json() };
}
const statusOf = async (id) => (await query('SELECT status FROM tickets WHERE id = $1', [id])).rows[0]?.status;
const codeOf = async (id) => (await query('SELECT code FROM tickets WHERE id = $1', [id])).rows[0]?.code;

async function panel(client, eventId) {
  const html = (await client.get(`/organizer/events/${eventId}`)).text;
  const out = {};
  for (const m of html.matchAll(/data-metric="(\w+)"><dt>[^<]*<\/dt><dd>([^<]*)<\/dd>/g)) out[m[1]] = m[2];
  return out;
}

let n = 0;
async function participant() {
  n += 1;
  const c = new Client(srv.base);
  await c.post('/signup', { form: { name: `P${n}`, email: `painel${n}@example.com`, password: 'segredo1' } });
  return c;
}

test('F07-C1/C2/X11/X12: cenário do passo 9 — receita pelo preço de cada compra (R$ 350,00)', async () => {
  const id = await createPublished(a, { name: 'E1 Painel', capacity: '2', price: '100,00' });
  const p = await participant();
  assert.equal((await p.post(`/events/${id}/purchase`, { form: { cardNumber: '4000000000000001' } })).status, 302);
  const t2 = await apiBuy(id, '4000000000000004');
  assert.equal(t2.status, 202);
  await waitFor(async () => (await statusOf(t2.body.ticketId)) === 'declined');
  const t3 = await apiBuy(id, '4000000000000001');
  await waitFor(async () => (await statusOf(t3.body.ticketId)) === 'confirmed');
  assert.equal((await a.post(`/organizer/events/${id}`, { form: editForm({ name: 'E1 Painel', capacity: '3', price: '150,00' }) })).status, 302);
  const t4 = await apiBuy(id, '4000000000000001');
  await waitFor(async () => (await statusOf(t4.body.ticketId)) === 'confirmed');
  await waitFor(async () => (await query(`SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status = 'pending'`, [id])).rows[0].n === 0);
  assert.deepEqual(await panel(a, id), {
    confirmed: '3', pending: '0', checkins: '0', available: '0', revenue: 'R$ 350,00', refunded: '0',
  });
});

test('F07-C1/X12: pendente da API conta em Pendentes e ocupa vaga', async () => {
  const id = await createPublished(a, { capacity: '4', price: '10,00' });
  const r = await apiBuy(id, '4000000000000003');
  assert.equal(r.status, 202);
  const m = await panel(a, id);
  assert.equal(m.pending, '1');
  assert.equal(m.available, '3');
  assert.equal(m.revenue, 'R$ 0,00');
  await waitFor(async () => (await statusOf(r.body.ticketId)) === 'confirmed');
  const m2 = await panel(a, id);
  assert.equal(m2.confirmed, '1');
  assert.equal(m2.pending, '0');
  assert.equal(m2.revenue, 'R$ 10,00');
});

test('X13: check-in incrementa Check-ins sem mudar Confirmados', async () => {
  const id = await createPublished(a, { capacity: '3' });
  const r = await apiBuy(id, '4000000000000001');
  await waitFor(async () => (await statusOf(r.body.ticketId)) === 'confirmed');
  const before = await panel(a, id);
  const ci = await a.post(`/organizer/events/${id}/checkin`, { form: { code: await codeOf(r.body.ticketId) } });
  assert.match(ci.text, /Entrada liberada/);
  const m = await panel(a, id);
  assert.equal(m.checkins, '1');
  assert.equal(m.confirmed, before.confirmed);
});

test('X14: após cancelar, painel 0/0/0/0/R$ 0,00/1 (estorno não soma receita)', async () => {
  const id = await createPublished(a, { capacity: '5', price: '50,00' });
  const slow = await apiBuy(id, '4000000000000003');
  const fast = await apiBuy(id, '4000000000000001');
  await waitFor(async () => (await statusOf(fast.body.ticketId)) === 'confirmed');
  assert.equal((await a.post(`/organizer/events/${id}/cancel`)).status, 302);
  const expected = { confirmed: '0', pending: '0', checkins: '0', available: '0', revenue: 'R$ 0,00', refunded: '1' };
  assert.deepEqual(await panel(a, id), expected);
  await waitFor(async () => (await query('SELECT processed_at FROM gateway_jobs WHERE ticket_id = $1', [slow.body.ticketId])).rows[0].processed_at);
  assert.equal(await statusOf(slow.body.ticketId), 'cancelled');
  assert.deepEqual(await panel(a, id), expected);
});

test('X10: aumentar lotação reflete nas vagas; painel só para o dono (R13)', async () => {
  const id = await createPublished(a, { name: 'Painel Secreto', capacity: '1', price: '77,00' });
  const r = await apiBuy(id, '4000000000000001');
  await waitFor(async () => (await statusOf(r.body.ticketId)) === 'confirmed');
  assert.equal((await panel(a, id)).available, '0');
  await a.post(`/organizer/events/${id}`, { form: editForm({ name: 'Painel Secreto', capacity: '4', price: '77,00' }) });
  assert.equal((await panel(a, id)).available, '3');
  const other = await b.get(`/organizer/events/${id}`);
  assert.equal(other.status, 404);
  assert.doesNotMatch(other.text, /data-metric|Painel Secreto|R\$ 77,00/);
});

test('F07-C1: 30 compras simultâneas pela API → painel Confirmados 5 e Vagas 0', async () => {
  const id = await createPublished(a, { capacity: '5', price: '10,00' });
  const res = await Promise.all(Array.from({ length: 30 }, (_, i) => apiBuy(id, '4000000000000001', `carga${i}@example.com`)));
  assert.equal(res.filter((r) => r.status === 202).length, 5);
  assert.equal(res.filter((r) => r.status === 409).length, 25);
  await waitFor(async () => (await panel(a, id)).confirmed === '5');
  const m = await panel(a, id);
  assert.equal(m.available, '0');
  assert.equal(m.revenue, 'R$ 50,00');
});
