export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Tagged template que escapa interpolações, exceto as marcadas com raw(). */
export function html(strings, ...values) {
  let out = '';
  strings.forEach((str, i) => {
    out += str;
    if (i < values.length) out += renderValue(values[i]);
  });
  return raw(out);
}

function renderValue(v) {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(renderValue).join('');
  if (v instanceof Raw) return v.value;
  return escapeHtml(v);
}

class Raw {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export function raw(value) {
  return new Raw(String(value));
}

export function layout({ title, user, body }) {
  const nav = user
    ? html`<span class="who">Olá, ${user.name} (${user.role === 'organizer' ? 'organizador' : 'participante'})</span>
        ${user.role === 'organizer' ? html`<a href="/organizer/events">Meus eventos</a>` : html`<a href="/my-tickets">Meus ingressos</a>`}
        <form method="post" action="/logout" class="inline"><button type="submit">Sair</button></form>`
    : html`<a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Catraca</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 960px; margin: 0 auto; padding: 1rem; color: #1d1d1f; }
  header { display: flex; gap: 1rem; align-items: center; border-bottom: 1px solid #ddd; padding-bottom: .5rem; margin-bottom: 1rem; flex-wrap: wrap; }
  header .brand { font-weight: 700; font-size: 1.2rem; margin-right: auto; text-decoration: none; color: inherit; }
  form.inline { display: inline; }
  .card { border: 1px solid #ddd; border-radius: 8px; padding: .75rem 1rem; margin: .75rem 0; }
  .error { color: #b00020; font-weight: 600; }
  .notice { color: #0a6b2d; font-weight: 600; }
  .soldout { color: #b00020; font-weight: 700; }
  label { display: block; margin: .4rem 0; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border-bottom: 1px solid #eee; padding: .4rem; text-align: left; }
  dl.metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; }
  dl.metrics div { border: 1px solid #ddd; border-radius: 6px; padding: .5rem; }
  dl.metrics dt { font-size: .85rem; color: #555; } dl.metrics dd { margin: 0; font-size: 1.3rem; font-weight: 700; }
</style>
</head>
<body>
<header><a class="brand" href="/">Catraca</a>${nav}</header>
<main>
${body}
</main>
</body>
</html>`;
}

export function sendPage(res, status, { title, user, body }) {
  res.status(status).type('html').send(layout({ title, user, body: String(body) }));
}
