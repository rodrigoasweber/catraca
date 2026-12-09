import { html, sendPage } from '../../lib/html.js';
import { formatCents, centsToInput } from '../../lib/money.js';
import { formatDateTime, toInputValue } from '../../lib/dates.js';
import { managementSections } from './management.js';
import { withSeats } from './seats.js';

export const STATUS_LABEL = { draft: 'Rascunho', published: 'Publicado', cancelled: 'Cancelado' };

export const FLASH = {
  created: 'Evento criado como rascunho',
  saved: 'Alterações salvas',
  published: 'Evento publicado',
  cancelled: 'Evento cancelado',
};

function eventFields(values = {}) {
  return html`
    <label>Nome <input name="name" value="${values.name ?? ''}" required></label>
    <label>Data e hora de início (horário de Brasília) <input name="startsAt" type="datetime-local" value="${values.startsAt ?? ''}" required></label>
    <label>Local <input name="venue" value="${values.venue ?? ''}" required></label>
    <label>Lotação <input name="capacity" type="number" min="1" step="1" value="${values.capacity ?? ''}" required></label>
    <label>Preço (R$) <input name="price" inputmode="decimal" value="${values.price ?? ''}" placeholder="100,00" required></label>`;
}

export function eventToFormValues(event) {
  return {
    name: event.name,
    startsAt: toInputValue(event.starts_at),
    venue: event.venue,
    capacity: event.capacity,
    price: centsToInput(event.price_cents),
  };
}

export function renderOrganizerList(res, user, events) {
  const rows = events.map((e) => html`<tr data-event-id="${e.id}">
      <td><a href="/organizer/events/${e.id}">${e.name}</a></td>
      <td>${formatDateTime(e.starts_at)}</td><td>${STATUS_LABEL[e.status]}</td>
      <td>${e.available} de ${e.capacity}</td></tr>`);
  sendPage(res, 200, {
    title: 'Meus eventos',
    user,
    body: html`<h1>Meus eventos</h1>
      <p><a href="/organizer/events/new">+ Novo evento</a></p>
      ${events.length
        ? html`<table><thead><tr><th>Evento</th><th>Início</th><th>Status</th><th>Vagas disponíveis</th></tr></thead><tbody>${rows}</tbody></table>`
        : html`<p>Você ainda não tem eventos.</p>`}`,
  });
}

export function renderNewEvent(res, user, { status = 200, error, values } = {}) {
  sendPage(res, status, {
    title: 'Novo evento',
    user,
    body: html`<h1>Novo evento</h1>
      ${error ? html`<p class="error">${error}</p>` : ''}
      <form method="post" action="/organizer/events">${eventFields(values)}<button type="submit">Criar rascunho</button></form>
      <p><a href="/organizer/events">Voltar</a></p>`,
  });
}

/**
 * Página de gestão do evento (R04). Exportada para que outras features (ex.: check-in)
 * re-renderizem a página com um resultado próprio em ctx.flash / ctx.results.
 */
export async function renderManagementPage(res, { event, user, status = 200, error, flash, values, results = {} }) {
  const [withAvail] = await withSeats([event]);
  const cancelled = event.status === 'cancelled';
  const ctx = { event: withAvail, user, flash, results };
  const extra = [];
  for (const section of managementSections()) extra.push(await section.render(ctx));

  sendPage(res, status, {
    title: event.name,
    user,
    body: html`<p><a href="/organizer/events">← Meus eventos</a></p>
      <h1>${event.name} <small data-status="${event.status}">[${STATUS_LABEL[event.status]}]</small></h1>
      ${flash ? html`<p class="notice">${flash}</p>` : ''}
      ${error ? html`<p class="error">${error}</p>` : ''}
      <section id="details" class="card">
        <p>Início: ${formatDateTime(event.starts_at)} · Local: ${event.venue}</p>
        <p>Lotação: ${event.capacity} · Preço: ${formatCents(event.price_cents)} · Vagas disponíveis: ${withAvail.available}</p>
        ${event.status === 'draft'
          ? html`<form method="post" action="/organizer/events/${event.id}/publish"><button type="submit">Publicar</button></form>`
          : ''}
      </section>
      ${extra}
      ${cancelled
        ? html`<p class="error">Evento cancelado: não pode ser editado nem republicado.</p>`
        : html`<section id="edit" class="card"><h2>Editar evento</h2>
            <form method="post" action="/organizer/events/${event.id}">${eventFields(values ?? eventToFormValues(event))}
            <button type="submit">Salvar alterações</button></form></section>`}`,
  });
}

export function renderNotFound(res, user) {
  sendPage(res, 404, { title: 'Evento não encontrado', user, body: html`<h1>Evento não encontrado</h1>` });
}

// --- Vitrine ---
const showcaseActions = new Map();

/** Permite que outra feature (compra) acrescente ações ao cartão de cada evento da vitrine. */
export function registerShowcaseAction(id, fn) {
  showcaseActions.set(id, fn);
}

export function renderShowcase(res, { user, events, status = 200, message }) {
  const cards = events.map((e) => html`<article class="card" data-event-id="${e.id}">
      <h2>${e.name}</h2>
      <p>${formatDateTime(e.starts_at)} · ${e.venue}</p>
      <p>Preço: ${formatCents(e.price_cents)} · Vagas disponíveis: ${e.available}</p>
      ${[...showcaseActions.values()].map((fn) => fn(e, user))}
    </article>`);
  sendPage(res, status, {
    title: 'Vitrine',
    user,
    body: html`<h1>Vitrine</h1>
      ${message ? html`<p class="${message.cls ?? 'notice'}">${message.text}</p>` : ''}
      ${events.length ? cards : html`<p>Nenhum evento à venda no momento.</p>`}`,
  });
}
