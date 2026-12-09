import { createApp } from '../src/app.js';
import { migrate } from '../src/migrate.js';
import { seed } from '../src/seed.js';
import { pool, query } from '../src/db.js';
import { startBackground, stopBackground } from '../src/background.js';

export const SEED = {
  orgA: { email: 'org.a@catraca.dev', password: 'catraca123' },
  orgB: { email: 'org.b@catraca.dev', password: 'catraca123' },
  participant: { email: 'participante@catraca.dev', password: 'catraca123' },
};
export const PARTNER_KEY = process.env.PARTNER_API_KEY || 'test-partner-key';

/** Sobe o app numa porta efêmera com banco limpo + seed. Retorna { base, close }. */
export async function startTestServer() {
  await migrate();
  const { rows } = await query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`,
  );
  if (rows.length) await query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await seed();
  const app = createApp();
  startBackground();
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async close() {
      await stopBackground();
      await new Promise((r) => server.close(r));
    },
  };
}

export async function closePool() {
  await pool.end();
}

/** Cliente HTTP com cookie jar, sem seguir redirecionamentos. */
export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = {};
  }

  async request(method, path, { form, json, headers = {} } = {}) {
    const h = { ...headers };
    const cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) h.cookie = cookie;
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    } else if (json !== undefined) {
      h['content-type'] = 'application/json';
      body = typeof json === 'string' ? json : JSON.stringify(json);
    }
    const res = await fetch(this.base + path, { method, headers: h, body, redirect: 'manual' });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (/Max-Age=0/i.test(sc)) delete this.cookies[name];
      else this.cookies[name] = value;
    }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, location: res.headers.get('location'), text, json: data };
  }

  get(path, opts) { return this.request('GET', path, opts); }
  post(path, opts) { return this.request('POST', path, opts); }

  async login({ email, password }) {
    const r = await this.post('/login', { form: { email, password } });
    if (r.status !== 302) throw new Error(`login falhou para ${email}: ${r.status}`);
    return r;
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Repete fn até retornar truthy ou estourar o tempo. */
export async function waitFor(fn, { timeout = 3000, interval = 25 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('waitFor: tempo esgotado');
    await sleep(interval);
  }
}

/** "AAAA-MM-DDTHH:MM" em horário de Brasília, deslocado em dias a partir de agora. */
export function localDate(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * 86400000 - 3 * 3600000);
  return d.toISOString().slice(0, 16);
}

/** Cria evento pela UI do organizador; retorna o id. */
export async function createEvent(client, fields = {}) {
  const form = { name: 'Evento Teste', startsAt: localDate(30), venue: 'Bar do Zé', capacity: '5', price: '100,00', ...fields };
  const r = await client.post('/organizer/events', { form });
  if (r.status !== 302) throw new Error(`createEvent falhou: ${r.status} ${r.text.match(/class="error">([^<]*)/)?.[1]}`);
  return r.location.match(/\/organizer\/events\/([^?]+)/)[1];
}

export async function publish(client, id) {
  const r = await client.post(`/organizer/events/${id}/publish`);
  if (r.status !== 302) throw new Error(`publish falhou: ${r.status}`);
}

export async function createPublished(client, fields) {
  const id = await createEvent(client, fields);
  await publish(client, id);
  return id;
}

/** Valores do formulário de edição a partir dos campos desejados. */
export function editForm(fields = {}) {
  return { name: 'Evento Teste', startsAt: localDate(30), venue: 'Bar do Zé', capacity: '5', price: '100,00', ...fields };
}
