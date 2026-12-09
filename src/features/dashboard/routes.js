import { html } from '../../lib/html.js';
import { formatCents } from '../../lib/money.js';
import { registerManagementSection } from '../events/management.js';
import { getDashboard } from './service.js';

const metric = (key, label, value) => html`<div data-metric="${key}"><dt>${label}</dt><dd>${value}</dd></div>`;

/** Seção "Painel" no topo da página de gestão (escopada ao dono pela própria página, R13). */
async function renderSection({ event }) {
  const d = await getDashboard(event);
  return html`<section id="dashboard" class="card"><h2>Painel</h2>
    <dl class="metrics">${metric('confirmed', 'Confirmados', d.confirmed)}${metric('pending', 'Pendentes', d.pending)}${metric('checkins', 'Check-ins', d.checkins)}${metric('available', 'Vagas disponíveis', d.available)}${metric('revenue', 'Receita', formatCents(d.revenueCents))}${metric('refunded', 'Estornados', d.refunded)}</dl>
    <p><small>Recarregue a página para atualizar.</small></p></section>`;
}

export function register() {
  registerManagementSection({ id: 'dashboard', order: 10, render: renderSection });
}
