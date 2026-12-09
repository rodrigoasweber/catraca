import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  startTestServer, closePool, Client, SEED, localDate, createEvent, publish, editForm,
} from './helpers.js';
import { query } from '../src/db.js';

let srv, a, b;
before(async () => {
  srv = await startTestServer();
  a = new Client(srv.base); await a.login(SEED.orgA);
  b = new Client(srv.base); await b.login(SEED.orgB);
});
after(async () => { await srv.close(); await closePool(); });

let seq = 0;
async function insertTicket(eventId, status, price = 10000) {
  seq += 1;
  await query(
    `INSERT INTO tickets (id, event_id, code, status, price_cents, channel) VALUES ($1, $2, $3, $4, $5, 'partner')`,
    [`tkt_f02_${seq}`, eventId, `F02CODE${String(seq).padStart(2, '0')}`.slice(0, 12), status, price],
  );
}

test('F02-C1/C5: cria evento como rascunho com página de gestão própria', async () => {
  const id = await createEvent(a, { name: 'Jazz no Porão', capacity: '2', price: '100,00' });
  assert.match(id, /^evt_/);
  const page = await a.get(`/organizer/events/${id}`);
  assert.equal(page.status, 200);
  assert.match(page.text, /Jazz no Porão/);
  assert.match(page.text, /Rascunho/);
  assert.match(page.text, /R\$ 100,00/);
  assert.match(page.text, /action="\/organizer\/events\/evt_[^"]+"/);
  const { rows } = await query('SELECT status, capacity, price_cents FROM events WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { status: 'draft', capacity: 2, price_cents: 10000 });
});

test('F02-C1: validação de lotação, preço e nome', async () => {
  const cases = [
    [{ capacity: '0' }, /lotação deve ser um número inteiro/],
    [{ capacity: '1.5' }, /lotação deve ser um número inteiro/],
    [{ price: '0' }, /preço deve ser maior que zero/],
    [{ price: 'abc' }, /Preço inválido/],
    [{ price: '99999999,99' }, /preço máximo/],
    [{ startsAt: '2027-02-30T21:00' }, /Informe a data e hora/],
    [{ startsAt: '2027-03-01T25:00' }, /Informe a data e hora/],
    [{ name: '' }, /Informe o nome/],
  ];
  const before = (await query('SELECT count(*) AS n FROM events')).rows[0].n;
  for (const [fields, msg] of cases) {
    const r = await a.post('/organizer/events', { form: editForm(fields) });
    assert.equal(r.status, 422, JSON.stringify(fields));
    assert.match(r.text, msg);
  }
  assert.equal((await query('SELECT count(*) AS n FROM events')).rows[0].n, before);
});

test('F02-C2: data no passado rejeitada ao criar e ao editar (R01)', async () => {
  const r = await a.post('/organizer/events', { form: editForm({ startsAt: localDate(-1) }) });
  assert.equal(r.status, 422);
  assert.match(r.text, /A data de início precisa estar no futuro/);

  const id = await createEvent(a);
  const e = await a.post(`/organizer/events/${id}`, { form: editForm({ startsAt: localDate(-1), name: 'Mudou' }) });
  assert.equal(e.status, 422);
  assert.match(e.text, /A data de início precisa estar no futuro/);
  assert.equal((await query('SELECT name FROM events WHERE id = $1', [id])).rows[0].name, 'Evento Teste');
});

test('F02-C3: rascunho fora da vitrine, publicado dentro, cancelado fora (R02)', async () => {
  const id = await createEvent(a, { name: 'Show Rascunho XYZ', capacity: '2' });
  const visitor = new Client(srv.base);
  assert.doesNotMatch((await visitor.get('/')).text, /Show Rascunho XYZ/);
  await publish(a, id);
  const home = (await visitor.get('/')).text;
  assert.match(home, /Show Rascunho XYZ/);
  assert.match(home, new RegExp(`data-event-id="${id}"[\\s\\S]*?Vagas disponíveis: 2`));
  // publicar de novo é rejeitado
  assert.equal((await a.post(`/organizer/events/${id}/publish`)).status, 409);
  await query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  assert.doesNotMatch((await visitor.get('/')).text, /Show Rascunho XYZ/);
});

test('F02-C4/C7: lotação vs vagas ocupadas (R03, R05)', async () => {
  const id = await createEvent(a, { capacity: '2' });
  await publish(a, id);
  await insertTicket(id, 'pending');
  await insertTicket(id, 'confirmed');
  const low = await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '1' }) });
  assert.equal(low.status, 422);
  assert.match(low.text, /A lotação não pode ser menor que as vagas ocupadas \(2\)/);
  const ok = await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '3' }) });
  assert.equal(ok.status, 302);
  let page = (await a.get(`/organizer/events/${id}`)).text;
  assert.match(page, /Lotação: 3/);
  assert.match(page, /Vagas disponíveis: 1/);
  // recusados, cancelados e estornados não ocupam vaga
  await insertTicket(id, 'declined');
  await insertTicket(id, 'refunded');
  await insertTicket(id, 'cancelled');
  page = (await a.get(`/organizer/events/${id}`)).text;
  assert.match(page, /Vagas disponíveis: 1/);
  // igual às ocupadas é aceito
  assert.equal((await a.post(`/organizer/events/${id}`, { form: editForm({ capacity: '2' }) })).status, 302);
});

test('F02-C6: organizador só vê e opera os próprios eventos (R13)', async () => {
  const id = await createEvent(a, { name: 'Segredo do A', venue: 'Local Secreto' });
  const list = await b.get('/organizer/events');
  assert.equal(list.status, 200);
  assert.doesNotMatch(list.text, /Segredo do A/);
  for (const r of [
    await b.get(`/organizer/events/${id}`),
    await b.post(`/organizer/events/${id}`, { form: editForm({ name: 'Hackeado' }) }),
    await b.post(`/organizer/events/${id}/publish`),
  ]) {
    assert.equal(r.status, 404);
    assert.match(r.text, /Evento não encontrado/);
    assert.doesNotMatch(r.text, /Segredo do A|Local Secreto/);
  }
  const { rows } = await query('SELECT name, status FROM events WHERE id = $1', [id]);
  assert.deepEqual(rows[0], { name: 'Segredo do A', status: 'draft' });
  assert.match((await a.get('/organizer/events')).text, /Segredo do A/);
});

test('F02-C7/X01: evento cancelado tem 0 vagas e não pode ser editado; guardas de F01 valem', async () => {
  const id = await createEvent(a, { name: 'Vai Cancelar' });
  await publish(a, id);
  await query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  const page = await a.get(`/organizer/events/${id}`);
  assert.match(page.text, /Vagas disponíveis: 0/);
  assert.doesNotMatch(page.text, /Salvar alterações/);
  const edit = await a.post(`/organizer/events/${id}`, { form: editForm({ name: 'Ressuscitado' }) });
  assert.equal(edit.status, 409);
  assert.match(edit.text, /Evento cancelado não pode ser editado/);
  assert.equal((await a.post(`/organizer/events/${id}/publish`)).status, 409);

  const p = new Client(srv.base); await p.login(SEED.participant);
  assert.equal((await p.get(`/organizer/events/${id}`)).status, 403);
  assert.equal((await p.post('/organizer/events', { form: editForm() })).status, 403);
  const v = await new Client(srv.base).get(`/organizer/events/${id}`);
  assert.equal(v.status, 302);
  assert.equal(v.location, '/login');
});
