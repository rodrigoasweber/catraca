import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, closePool, Client, SEED } from './helpers.js';
import { seed } from '../src/seed.js';
import { query } from '../src/db.js';

let srv;
before(async () => { srv = await startTestServer(); });
after(async () => { await srv.close(); await closePool(); });

test('F01-C6: seed cria 2 organizadores e 1 participante e é idempotente', async () => {
  await seed();
  await seed();
  const { rows } = await query(`SELECT email, role FROM users WHERE email LIKE '%@catraca.dev' ORDER BY email`);
  assert.deepEqual(rows, [
    { email: 'org.a@catraca.dev', role: 'organizer' },
    { email: 'org.b@catraca.dev', role: 'organizer' },
    { email: 'participante@catraca.dev', role: 'participant' },
  ]);
});

test('F01-C6: login com contas da seed redireciona conforme o papel', async () => {
  const a = new Client(srv.base);
  assert.equal((await a.login(SEED.orgA)).location, '/organizer/events');
  const p = new Client(srv.base);
  assert.equal((await p.login(SEED.participant)).location, '/');
});

test('F01-C4: cadastro, login, logout e e-mail duplicado', async () => {
  const c = new Client(srv.base);
  const r = await c.post('/signup', { form: { name: 'Ana Souza', email: 'ana@example.com', password: 'segredo1' } });
  assert.equal(r.status, 302);
  assert.match((await c.get('/')).text, /Ana Souza/);
  await c.post('/logout');
  assert.doesNotMatch((await c.get('/')).text, /Ana Souza/);
  assert.equal((await c.get('/my-tickets')).status, 302);

  const again = await new Client(srv.base).post('/signup', { form: { name: 'Outra', email: 'ANA@example.com', password: 'segredo1' } });
  assert.equal(again.status, 422);
  assert.match(again.text, /E-mail já cadastrado/);

  const bad = await new Client(srv.base).login({ email: 'ana@example.com', password: 'segredo1' });
  assert.equal(bad.location, '/');
  const wrong = await new Client(srv.base).post('/login', { form: { email: 'ana@example.com', password: 'errada' } });
  assert.equal(wrong.status, 401);
});

test('F01-C4: validação do cadastro', async () => {
  const c = new Client(srv.base);
  assert.equal((await c.post('/signup', { form: { name: '', email: 'x@y.com', password: 'segredo1' } })).status, 422);
  assert.equal((await c.post('/signup', { form: { name: 'X', email: 'invalido', password: 'segredo1' } })).status, 422);
  assert.equal((await c.post('/signup', { form: { name: 'X', email: 'x@y.com', password: '123' } })).status, 422);
});

test('F01-C5: visitante e participante não acessam a área de organizador', async () => {
  const visitor = new Client(srv.base);
  const v = await visitor.get('/organizer/events');
  assert.equal(v.status, 302);
  assert.equal(v.location, '/login');
  const p = new Client(srv.base);
  await p.login(SEED.participant);
  const r = await p.get('/organizer/events');
  assert.equal(r.status, 403);
  assert.match(r.text, /Acesso negado/);
});
