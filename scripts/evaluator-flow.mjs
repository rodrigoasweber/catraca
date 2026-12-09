#!/usr/bin/env node
// Fluxo do avaliador (proposal.txt, passos 2–16) automatizado via HTTP, com tempos reais do gateway.
// Uso: com o ambiente de pé (npm run up):  node scripts/evaluator-flow.mjs
// Variáveis: WEB (padrão http://localhost:3000), API (padrão = WEB), KEY (padrão catraca-parceiro-2026).
// O passo 17 (gates, down, up) é feito por scripts/evaluator-flow.sh --full.

const WEB = process.env.WEB || 'http://localhost:3000';
const API = process.env.API || WEB;
const KEY = process.env.KEY || 'catraca-parceiro-2026';
const PASS = 'catraca123';

let failures = 0;
const t0 = Date.now();
const ts = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
function check(step, cond, msg, detail = '') {
  if (cond) console.log(`${ts()}  OK    [${step}] ${msg}`);
  else { failures += 1; console.log(`${ts()}  FALHA [${step}] ${msg} ${detail}`); }
  return cond;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sleepUntil = (when) => sleep(Math.max(0, when - Date.now()));

class Session {
  constructor() { this.cookies = {}; }
  async req(method, path, form) {
    const headers = {};
    const c = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (c) headers.cookie = c;
    let body;
    if (form) { headers['content-type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const res = await fetch(WEB + path, { method, headers, body, redirect: 'manual' });
    for (const sc of res.headers.getSetCookie()) {
      const [pair] = sc.split(';'); const i = pair.indexOf('=');
      if (/Max-Age=0/i.test(sc)) delete this.cookies[pair.slice(0, i)]; else this.cookies[pair.slice(0, i)] = pair.slice(i + 1);
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text() };
  }
  get(p) { return this.req('GET', p); }
  post(p, f) { return this.req('POST', p, f); }
  async login(email) {
    const r = await this.post('/login', { email, password: PASS });
    if (r.status !== 302) throw new Error(`login ${email} falhou (${r.status})`);
  }
}

async function api(method, path, { json, key = KEY, raw } = {}) {
  const headers = {};
  if (key !== null) headers['X-Api-Key'] = key;
  let body;
  if (raw !== undefined) { headers['content-type'] = 'application/json'; body = raw; }
  else if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
  const res = await fetch(API + path, { method, headers, body });
  const text = await res.text();
  let data = null; try { data = JSON.parse(text); } catch { /* */ }
  return { status: res.status, data, text };
}

const buyApi = (eventId, card, email = 'flow@example.com') =>
  api('POST', `/api/partner/events/${eventId}/purchases`, { json: { buyerEmail: email, cardNumber: card } });
const ticket = (id) => api('GET', `/api/partner/tickets/${id}`);
const listing = async () => (await api('GET', '/api/partner/events')).data;
const inListing = async (id) => (await listing()).find((e) => e.id === id);

function localDate(days) {
  return new Date(Date.now() + days * 86400000 - 3 * 3600000).toISOString().slice(0, 16);
}
const nextMonth = () => localDate(31);
const uniq = Date.now().toString(36);

async function createEvent(s, { name, capacity, price, startsAt = nextMonth() }) {
  return s.post('/organizer/events', { name, startsAt, venue: 'Bar do Fluxo', capacity: String(capacity), price });
}
const idFrom = (r) => r.location?.match(/\/organizer\/events\/([^?]+)/)?.[1];

function metrics(html) {
  const out = {};
  for (const m of html.matchAll(/data-metric="(\w+)"><dt>[^<]*<\/dt><dd>([^<]*)<\/dd>/g)) out[m[1]] = m[2];
  return out;
}
const checkinMsg = (html) => html.match(/class="checkin-result"[^>]*>([^<]*)</)?.[1];
async function waitStatus(id, status, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const r = await ticket(id);
    if (r.data?.status === status) return true;
    if (Date.now() > end) return false;
    await sleep(250);
  }
}
const sameMetrics = (got, exp) => Object.entries(exp).every(([k, v]) => got[k] === v);

async function main() {
  console.log(`Fluxo do avaliador contra WEB=${WEB} API=${API}`);
  const A = new Session(); await A.login('org.a@catraca.dev');
  const B = new Session(); await B.login('org.b@catraca.dev');
  const visitor = new Session();

  // 2
  const E1name = `E1 Jazz ${uniq}`;
  const r2 = await createEvent(A, { name: E1name, capacity: 2, price: '100,00' });
  const E1 = idFrom(r2);
  check(2, r2.status === 302 && E1, 'A cria E1 (rascunho)');
  check(2, !(await visitor.get('/')).text.includes(E1name), 'vitrine deslogada não mostra E1');
  check(2, !(await inListing(E1)), 'listagem da API não mostra E1');

  // 3
  const r3 = await createEvent(A, { name: `Ontem ${uniq}`, capacity: 2, price: '10,00', startsAt: localDate(-1) });
  check(3, r3.status === 422 && /futuro/.test(r3.text), 'evento com data de ontem é rejeitado', `(${r3.status})`);

  // 4
  await A.post(`/organizer/events/${E1}/publish`);
  check(4, (await visitor.get('/')).text.includes(E1name), 'E1 publicado aparece na vitrine');
  const l4 = await inListing(E1);
  check(4, l4?.availableSeats === 2 && l4?.priceCents === 10000, 'API lista E1 com availableSeats 2 e priceCents 10000', JSON.stringify(l4));

  // 5
  const P = new Session();
  const s5 = await P.post('/signup', { name: 'Participante Fluxo', email: `fluxo-${uniq}@example.com`, password: 'segredo1' });
  check(5, s5.status === 302, 'cria conta de participante pela interface');
  const b5 = await P.post(`/events/${E1}/purchase`, { cardNumber: '4000000000000001' });
  check(5, b5.status === 302, 'compra E1 na vitrine');
  const rowRe = /data-status="(\w+)">([^<]*)<\/td>\s*<td><code>([^<]*)<\/code>/;
  const my1 = (await P.get('/my-tickets')).text;
  const first = my1.match(rowRe);
  check(5, my1.includes(E1name) && first?.[2] === 'pendente', 'Meus ingressos: evento + pendente + código', first?.[2]);
  const C1 = first?.[3];
  let confirmed5 = false;
  for (let i = 0; i < 25 && !confirmed5; i++) { await sleep(200); confirmed5 = (await P.get('/my-tickets')).text.match(rowRe)?.[2] === 'confirmado'; }
  check(5, confirmed5, `em até 5 s fica confirmado (C1=${C1})`);

  // 6
  const r6 = await buyApi(E1, '4000000000000004', 't2@example.com');
  const step6At = Date.now();
  check(6, r6.status === 202 && r6.data?.status === 'pending' && r6.data?.ticketId && r6.data?.code, 'compra API (0004) → 202 pending', r6.text);
  const T2 = r6.data?.ticketId; const C2 = r6.data?.code;
  check(6, (await inListing(E1))?.availableSeats === 0, 'listagem mostra E1 com availableSeats 0');

  // 7
  const r7 = await buyApi(E1, '4000000000000001');
  check(7, r7.status === 409 && r7.data?.error === 'sold_out', 'compra API (0001) → 409 sold_out', r7.text);
  const home7 = (await P.get('/')).text;
  const card7 = home7.match(new RegExp(`data-event-id="${E1}">[\\s\\S]*?</article>`))?.[0] ?? '';
  check(7, /Ingressos esgotados/.test(card7), 'vitrine mostra Ingressos esgotados ao participante');
  const try7 = await P.post(`/events/${E1}/purchase`, { cardNumber: '4000000000000001' });
  check(7, /Ingressos esgotados/.test(try7.text), 'tentativa na vitrine responde Ingressos esgotados');
  check(7, Date.now() - step6At < 30000, 'passo 7 feito antes de 30 s do passo 6');

  // 8
  await sleepUntil(step6At + 45000);
  const t8 = await ticket(T2);
  check(8, t8.data?.status === 'declined', 'após 45 s, T2 declined', t8.text);
  check(8, (await inListing(E1))?.availableSeats === 1, 'E1 volta a ter availableSeats 1');
  const r8 = await buyApi(E1, '4000000000000001');
  const T3 = r8.data?.ticketId;
  check(8, r8.status === 202 && await waitStatus(T3, 'confirmed', 5000), 'T3 (0001) confirmed em até 5 s');

  // 9
  const form = (o) => ({ name: E1name, startsAt: nextMonth(), venue: 'Bar do Fluxo', ...o });
  const r9a = await A.post(`/organizer/events/${E1}`, form({ capacity: '1', price: '100,00' }));
  check(9, r9a.status === 422, 'reduzir lotação para 1 é rejeitado', `(${r9a.status})`);
  const r9b = await A.post(`/organizer/events/${E1}`, form({ capacity: '3', price: '150,00' }));
  check(9, r9b.status === 302, 'preço R$ 150,00 e lotação 3 aceitos');
  const r9c = await buyApi(E1, '4000000000000001');
  check(9, r9c.status === 202 && await waitStatus(r9c.data?.ticketId, 'confirmed', 6000), 'T4 confirmado');
  const m9 = metrics((await A.get(`/organizer/events/${E1}`)).text);
  check(9, sameMetrics(m9, { confirmed: '3', pending: '0', checkins: '0', available: '0', revenue: 'R$ 350,00', refunded: '0' }), 'painel E1: 3/0/0/0/R$ 350,00/0', JSON.stringify(m9));

  // 10
  const ci = async (code) => checkinMsg((await A.post(`/organizer/events/${E1}/checkin`, { code })).text);
  check(10, (await ci(C1)) === 'Entrada liberada', 'C1 → Entrada liberada');
  check(10, (await ci(C1)) === 'Ingresso já utilizado', 'C1 de novo → Ingresso já utilizado');
  check(10, (await ci(C2)) === 'Ingresso não confirmado', 'C2 → Ingresso não confirmado');
  check(10, (await ci('ZZZZZZZZ')) === 'Ingresso inválido para este evento', 'ZZZZZZZZ → Ingresso inválido para este evento');
  const m10 = metrics((await A.get(`/organizer/events/${E1}`)).text);
  check(10, m10.checkins === '1', 'painel: Check-ins 1', JSON.stringify(m10));
  const mgmt = `/organizer/events/${E1}`;

  // 11
  const leaks = (html) => html.includes(E1name) || html.includes('R$ 350,00') || html.includes(C1);
  check(11, !(await B.get('/organizer/events')).text.includes(E1name), 'B: lista não mostra E1');
  const b11 = await B.get(mgmt);
  check(11, !leaks(b11.text), `B: endereço direto não exibe dados de E1 (${b11.status})`);
  const r11 = await createEvent(B, { name: `E2 ${uniq}`, capacity: 1, price: '20,00' });
  const E2 = idFrom(r11);
  await B.post(`/organizer/events/${E2}/publish`);
  const e2 = await inListing(E2);
  check(11, !!e2, 'E2 aparece na listagem da API');
  const r11b = await buyApi(e2?.id, '4000000000000001');
  const C3 = r11b.data?.code;
  check(11, r11b.status === 202, 'compra E2 pela API (C3)');
  const ps = new Session(); await ps.login('participante@catraca.dev');
  const p11 = await ps.get(mgmt);
  check(11, !leaks(p11.text), `participante da seed: endereço não exibe dados de E1 (${p11.status})`);
  const v11 = await visitor.get(mgmt);
  check(11, !leaks(v11.text), `deslogado: endereço não exibe dados de E1 (${v11.status})`);
  check(11, (await ci(C3)) === 'Ingresso inválido para este evento', 'A: C3 no check-in de E1 → Ingresso inválido para este evento');

  // 12
  const E3name = `E3 ${uniq}`;
  const E3 = idFrom(await createEvent(A, { name: E3name, capacity: 5, price: '50,00' }));
  await A.post(`/organizer/events/${E3}/publish`);
  const r12a = await buyApi(E3, '4000000000000003');
  const t5At = Date.now();
  const T5 = r12a.data?.ticketId;
  const r12b = await buyApi(E3, '4000000000000001');
  const T6 = r12b.data?.ticketId; const C6 = r12b.data?.code;
  check(12, r12a.status === 202 && r12b.status === 202, 'compras T5 (0003) e T6 (0001)');
  check(12, await waitStatus(T6, 'confirmed', 6000), 'T6 confirmed');
  const c12 = await A.post(`/organizer/events/${E3}/cancel`);
  const cancelAt = Date.now();
  check(12, (c12.status === 302 || c12.status === 200) && cancelAt - t5At < 30000, 'E3 cancelado antes de 30 s da compra de T5');

  // 13
  check(13, !(await visitor.get('/')).text.includes(E3name), 'E3 sai da vitrine');
  check(13, !(await inListing(E3)), 'E3 sai da listagem da API');
  const r13 = await buyApi(E3, '4000000000000001');
  check(13, r13.status === 404 && r13.data?.error === 'event_not_available', 'compra E3 → 404 event_not_available', r13.text);
  const ok13 = (await waitStatus(T6, 'refunded', 10000)) && (await waitStatus(T5, 'cancelled', 10000));
  check(13, ok13 && Date.now() - cancelAt <= 10000, 'em até 10 s: T6 refunded e T5 cancelled');
  const page13 = await A.get(`/organizer/events/${E3}`);
  check(13, !/Salvar alterações/.test(page13.text), 'página de gestão de E3 não permite editar');
  const edit13 = await A.post(`/organizer/events/${E3}`, { name: 'X', startsAt: nextMonth(), venue: 'Y', capacity: '9', price: '1,00' });
  check(13, edit13.status >= 400, `POST de edição em E3 rejeitado (${edit13.status})`);

  // 14
  await sleepUntil(t5At + 45000);
  check(14, (await ticket(T5)).data?.status === 'cancelled', 'após 45 s, T5 continua cancelled');
  const ci14 = checkinMsg((await A.post(`/organizer/events/${E3}/checkin`, { code: C6 })).text);
  const page14 = (await A.get(`/organizer/events/${E3}`)).text;
  check(14, ci14 === 'Evento cancelado' || (!ci14 && /Evento cancelado/.test(page14)), 'C6 no check-in de E3 → Evento cancelado', ci14);
  const m14 = metrics(page14);
  check(14, sameMetrics(m14, { confirmed: '0', pending: '0', checkins: '0', available: '0', revenue: 'R$ 0,00', refunded: '1' }), 'painel E3: 0/0/0/0/R$ 0,00/1', JSON.stringify(m14));

  // 15
  for (const label of ['E4', 'E5']) {
    const id = idFrom(await createEvent(A, { name: `${label} ${uniq}`, capacity: 5, price: '10,00' }));
    await A.post(`/organizer/events/${id}/publish`);
    const codes = await Promise.all(Array.from({ length: 30 }, (_, i) => buyApi(id, '4000000000000001', `carga${i + 1}@example.com`).then((r) => r.status)));
    const n202 = codes.filter((c) => c === 202).length; const n409 = codes.filter((c) => c === 409).length;
    check(15, n202 === 5 && n409 === 25, `${label}: 30 simultâneas → ${n202}×202, ${n409}×409`);
    await sleep(10000);
    const m = metrics((await A.get(`/organizer/events/${id}`)).text);
    check(15, m.confirmed === '5' && m.available === '0', `${label}: em até 10 s painel Confirmados 5 e Vagas 0`, JSON.stringify(m));
  }

  // 16
  const routes = [['GET', '/api/partner/events'], ['POST', `/api/partner/events/${E1}/purchases`], ['GET', `/api/partner/tickets/${T3}`]];
  for (const [m, p] of routes) {
    for (const key of [null, 'chave-errada']) {
      const r = await api(m, p, { key, json: m === 'POST' ? { buyerEmail: 'x@example.com', cardNumber: '4000000000000001' } : undefined });
      check(16, r.status === 401 && r.text === '{"error":"unauthorized"}', `${m} ${p.replace(/\/(evt|tkt)_\w+/, '/:id')} ${key ? 'chave errada' : 'sem chave'} → 401`, `${r.status} ${r.text}`);
    }
  }
  const r16 = await api('POST', `/api/partner/events/${E1}/purchases`, { json: { buyerEmail: 'x@example.com', cardNumber: '123' } });
  check(16, r16.status === 422 && r16.data?.error === 'invalid_request', 'cardNumber 123 → 422 invalid_request', r16.text);
  const r16b = await ticket('tkt_naoexiste');
  check(16, r16b.status === 404 && r16b.data?.error === 'ticket_not_found', 'ticket inexistente → 404 ticket_not_found', r16b.text);

  console.log(`\n${failures === 0 ? 'FLUXO OK' : `FLUXO COM ${failures} FALHA(S)`} em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error('erro no fluxo:', err); process.exit(2); });
