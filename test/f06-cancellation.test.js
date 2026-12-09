import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestServer, closePool, Client, SEED, createEvent, createPublished, editForm, waitFor, sleep,
} from './helpers.js';
import { query } from '../src/db.js';
import { purchase, PurchaseError } from '../src/features/purchases/service.js';
import { cancelEvent } from '../src/features/cancellation/service.js';
import { EventError } from '../src/features/events/service.js';

// Escala de teste do gateway (GATEWAY_DELAY_SCALE=0.01): final 0001 responde em 20–50 ms,
// final 0003 em 300–400 ms.
const CARD_FAST_OK = '4000000000000001';
const CARD_SLOW_OK = '4000000000000003';
const NOT_PUBLISHED = 'Só é possível cancelar um evento publicado';

let srv, a, b, p;
const SEED_ID = {}; // ids dos organizadores do seed (para chamar o service diretamente)
before(async () => {
  srv = await startTestServer();
  const { rows } = await query('SELECT id, email FROM users WHERE email IN ($1, $2)', [SEED.orgA.email, SEED.orgB.email]);
  for (const r of rows) SEED_ID[r.email === SEED.orgA.email ? 'orgA' : 'orgB'] = r.id;
  a = new Client(srv.base); await a.login(SEED.orgA);
  b = new Client(srv.base); await b.login(SEED.orgB);
  p = new Client(srv.base); await p.login(SEED.participant);
});
after(async () => { await srv.close(); await closePool(); });

const statusOf = async (id) => (await query('SELECT status FROM tickets WHERE id = $1', [id])).rows[0].status;
const eventRow = async (id) => (await query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const ticketCount = async (id) => (await query('SELECT count(*) AS n FROM tickets WHERE event_id = $1', [id])).rows[0].n;
const jobProcessed = async (ticketId) =>
  (await query('SELECT processed_at FROM gateway_jobs WHERE ticket_id = $1', [ticketId])).rows[0].processed_at !== null;

/** Compra pela vitrine com o participante do seed e devolve o id do ingresso criado. */
async function webBuy(eventId, cardNumber) {
  const r = await p.post(`/events/${eventId}/purchase`, { form: { cardNumber } });
  assert.equal(r.status, 302, `compra falhou: ${r.status}`);
  const { rows } = await query(
    'SELECT id FROM tickets WHERE event_id = $1 AND card_last4 = $2 ORDER BY created_at DESC LIMIT 1',
    [eventId, cardNumber.slice(-4)],
  );
  return rows[0].id;
}

/** Cenário do contrato (T1–T4): E3 com T5 pendente (0003) e T6 confirmado (0001), cancelado. */
let E3, T5, T6;
test('F06-T1: E3 publicado com T5 pendente (0003) e T6 confirmado (0001)', async () => {
  E3 = await createPublished(a, { name: 'Show Cancelável', capacity: '5' });
  T5 = await webBuy(E3, CARD_SLOW_OK);
  T6 = await webBuy(E3, CARD_FAST_OK);
  await waitFor(async () => (await statusOf(T6)) === 'confirmed');
  assert.equal(await statusOf(T5), 'pending');
});

test('F06-T2/C1: seção de cancelamento na gestão; POST cancela e redireciona com "Cancelado"', async () => {
  const page = (await a.get(`/organizer/events/${E3}`)).text;
  assert.match(page, /<section id="cancel"/);
  assert.match(page, new RegExp(`<form method="post" action="/organizer/events/${E3}/cancel" onsubmit="return confirm\\(`));
  assert.match(page, /<button type="submit">Cancelar evento<\/button>/);
  assert.match(page, /irreversível/);

  assert.equal(await statusOf(T5), 'pending', 'T5 ainda pendente antes do cancelamento');
  const r = await a.post(`/organizer/events/${E3}/cancel`);
  assert.equal(r.status, 302);
  assert.equal(r.location, `/organizer/events/${E3}?flash=cancelled`);
  const after = await a.get(r.location);
  assert.equal(after.status, 200);
  assert.match(after.text, /data-status="cancelled">\[Cancelado\]/);
  assert.match(after.text, /class="notice">Evento cancelado</);
  const ev = await eventRow(E3);
  assert.equal(ev.status, 'cancelled');
  assert.ok(ev.cancelled_at instanceof Date);
});

test('F06-T3/C3: imediatamente após cancelar, T5 cancelled e T6 refunded', async () => {
  assert.equal(await statusOf(T5), 'cancelled');
  assert.equal(await statusOf(T6), 'refunded');
});

test('F06-T4/C3/X09: resposta tardia do gateway (0003 aprovado) não altera T5', async () => {
  await sleep(600); // > 400 ms: a resposta de T5 já venceu
  await waitFor(() => jobProcessed(T5), { timeout: 3000 });
  assert.equal(await statusOf(T5), 'cancelled');
  assert.equal(await statusOf(T6), 'refunded');
});

test('F06-C3: "Meus ingressos" do participante mostra cancelado e estornado', async () => {
  const page = (await p.get('/my-tickets')).text;
  assert.match(page, new RegExp(`<tr data-ticket-id="${T5}">[\\s\\S]*?<td data-status="cancelled">cancelado</td>`));
  assert.match(page, new RegExp(`<tr data-ticket-id="${T6}">[\\s\\S]*?<td data-status="refunded">estornado</td>`));
});

test('F06-T5/C2/X08: evento cancelado sai da vitrine', async () => {
  const home = (await new Client(srv.base).get('/')).text;
  assert.doesNotMatch(home, new RegExp(`data-event-id="${E3}"`));
  assert.doesNotMatch(home, /Show Cancelável/);
  assert.doesNotMatch((await p.get('/')).text, new RegExp(`data-event-id="${E3}"`));
});

test('F06-T6/C2/X09: compra em evento cancelado → 404 e nenhum ticket novo', async () => {
  const before = await ticketCount(E3);
  const r = await p.post(`/events/${E3}/purchase`, { form: { cardNumber: CARD_FAST_OK } });
  assert.equal(r.status, 404);
  await assert.rejects(
    purchase({ eventId: E3, channel: 'partner', buyerEmail: 'x@example.com', cardNumber: CARD_FAST_OK }),
    (err) => err instanceof PurchaseError && err.code === 'event_not_available',
  );
  assert.equal(await ticketCount(E3), before);
});

test('F06-T7/X08: página de gestão do cancelado sem edição e sem botão de cancelar', async () => {
  const page = (await a.get(`/organizer/events/${E3}`)).text;
  assert.doesNotMatch(page, /<section id="edit"/);
  assert.doesNotMatch(page, new RegExp(`<form method="post" action="/organizer/events/${E3}">`));
  assert.doesNotMatch(page, /Salvar alterações/);
  assert.doesNotMatch(page, /<section id="cancel"/);
  assert.doesNotMatch(page, /\/cancel"/);
  assert.doesNotMatch(page, /<button type="submit">Cancelar evento<\/button>/);
  assert.doesNotMatch(page, /\/publish"/);
});

test('F06-T8/X08: POST de edição e de publicação em evento cancelado → 409, dados inalterados', async () => {
  const before = await eventRow(E3);
  const edit = await a.post(`/organizer/events/${E3}`, { form: editForm({ name: 'Outro nome', capacity: '50' }) });
  assert.equal(edit.status, 409);
  const pub = await a.post(`/organizer/events/${E3}/publish`);
  assert.equal(pub.status, 409);
  const after = await eventRow(E3);
  assert.equal(after.status, 'cancelled');
  assert.equal(after.name, before.name);
  assert.equal(after.capacity, before.capacity);
  assert.equal(after.price_cents, before.price_cents);
});

test('F06-T9/C1: cancelar rascunho ou já cancelado → 409 com a mensagem', async () => {
  const draft = await createEvent(a, { name: 'Rascunho X' });
  const draftPage = (await a.get(`/organizer/events/${draft}`)).text;
  assert.doesNotMatch(draftPage, /<section id="cancel"/, 'rascunho não oferece cancelamento');
  const r1 = await a.post(`/organizer/events/${draft}/cancel`);
  assert.equal(r1.status, 409);
  assert.match(r1.text, new RegExp(`class="error">${NOT_PUBLISHED}<`));
  assert.equal((await eventRow(draft)).status, 'draft');

  const r2 = await a.post(`/organizer/events/${E3}/cancel`);
  assert.equal(r2.status, 409);
  assert.match(r2.text, new RegExp(`class="error">${NOT_PUBLISHED}<`));
  assert.match(r2.text, /\[Cancelado\]/);

  await assert.rejects(cancelEvent(SEED_ID.orgA, draft), (e) => e instanceof EventError && e.status === 409 && e.message === NOT_PUBLISHED);
});

test('F06-T10/R13: B não cancela evento de A (404, continua publicado); inexistente → 404', async () => {
  const id = await createPublished(a, { name: 'Evento de A' });
  const ticket = await webBuy(id, CARD_FAST_OK);
  await waitFor(async () => (await statusOf(ticket)) === 'confirmed');
  const r = await b.post(`/organizer/events/${id}/cancel`);
  assert.equal(r.status, 404);
  assert.doesNotMatch(r.text, /Evento de A/);
  assert.equal((await eventRow(id)).status, 'published');
  assert.equal(await statusOf(ticket), 'confirmed');
  const draft = await createEvent(a);
  assert.equal((await b.post(`/organizer/events/${draft}/cancel`)).status, 404, 'rascunho de outro dono também 404');
  assert.equal((await a.post('/organizer/events/evt_inexistente/cancel')).status, 404);
  assert.equal(await cancelEvent(SEED_ID.orgB, id), null);
});

test('R13: participante → 403; visitante → login', async () => {
  const id = await createPublished(a);
  assert.equal((await p.post(`/organizer/events/${id}/cancel`)).status, 403);
  const v = await new Client(srv.base).post(`/organizer/events/${id}/cancel`);
  assert.equal(v.status, 302);
  assert.equal(v.location, '/login');
  assert.equal((await eventRow(id)).status, 'published');
});

test('R07/R11: cancelamento concorrente com compras não deixa ingresso pending/confirmed', async () => {
  for (let round = 0; round < 5; round++) {
    const id = await createPublished(a, { capacity: '50' });
    // Algumas compras antes, para haver pendentes e confirmados no momento do cancelamento.
    await purchase({ eventId: id, channel: 'partner', buyerEmail: 'pre@example.com', cardNumber: CARD_SLOW_OK });
    await purchase({ eventId: id, channel: 'partner', buyerEmail: 'pre@example.com', cardNumber: CARD_FAST_OK });
    const buys = Array.from({ length: 20 }, (_, i) =>
      purchase({ eventId: id, channel: 'partner', buyerEmail: `corrida${i}@example.com`, cardNumber: i % 2 ? CARD_FAST_OK : CARD_SLOW_OK }));
    const cancel = a.post(`/organizer/events/${id}/cancel`);
    const [cancelRes, ...results] = await Promise.allSettled([cancel, ...buys]);
    assert.equal(cancelRes.status, 'fulfilled');
    assert.equal(cancelRes.value.status, 302, `rodada ${round}`);
    for (const r of results) {
      if (r.status === 'rejected') {
        assert.ok(r.reason instanceof PurchaseError && r.reason.code === 'event_not_available', String(r.reason));
      }
    }
    const live = async () => (await query(
      `SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')`, [id],
    )).rows[0].n;
    assert.equal(await live(), 0, `rodada ${round}: logo após o cancelamento`);
    // Depois que todas as respostas do gateway forem entregues, continua sem pending/confirmed.
    await waitFor(async () => (await query(
      `SELECT count(*) AS n FROM gateway_jobs j JOIN tickets t ON t.id = j.ticket_id
       WHERE t.event_id = $1 AND j.processed_at IS NULL`, [id],
    )).rows[0].n === 0, { timeout: 3000 });
    assert.equal(await live(), 0, `rodada ${round}: após as respostas do gateway`);
    assert.equal((await eventRow(id)).status, 'cancelled');
  }
});
