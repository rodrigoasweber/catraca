import { findSessionUser } from './service.js';
import { sendPage, html } from '../../lib/html.js';

export const SESSION_COOKIE = 'sid';

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** Resolve req.user a partir do cookie de sessão (ou null). */
export async function loadUser(req, res, next) {
  try {
    req.sessionToken = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
    req.user = await findSessionUser(req.sessionToken);
    next();
  } catch (err) {
    next(err);
  }
}

/** Sem login → 302 /login. Papel diferente → 403. */
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.redirect(302, '/login');
    if (req.user.role !== role) {
      return sendPage(res, 403, { title: 'Acesso negado', user: req.user, body: html`<h1>Acesso negado</h1><p>Esta área não está disponível para a sua conta.</p>` });
    }
    next();
  };
}
