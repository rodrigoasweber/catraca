import express from 'express';
import { html, sendPage } from '../../lib/html.js';
import { SESSION_COOKIE } from './middleware.js';
import { authenticate, createParticipant, createSession, deleteSession, ValidationError } from './service.js';

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`);
}

function signupForm({ error, values = {} } = {}) {
  return html`<h1>Criar conta</h1>
    ${error ? html`<p class="error">${error}</p>` : ''}
    <form method="post" action="/signup">
      <label>Nome <input name="name" value="${values.name ?? ''}" required></label>
      <label>E-mail <input name="email" type="email" value="${values.email ?? ''}" required></label>
      <label>Senha <input name="password" type="password" required minlength="6"></label>
      <button type="submit">Criar conta</button>
    </form>
    <p>Já tem conta? <a href="/login">Entrar</a></p>`;
}

function loginForm({ error, email = '' } = {}) {
  return html`<h1>Entrar</h1>
    ${error ? html`<p class="error">${error}</p>` : ''}
    <form method="post" action="/login">
      <label>E-mail <input name="email" type="email" value="${email}" required></label>
      <label>Senha <input name="password" type="password" required></label>
      <button type="submit">Entrar</button>
    </form>
    <p>Novo por aqui? <a href="/signup">Criar conta</a></p>`;
}

export function register(app) {
  const r = express.Router();

  r.get('/health', (req, res) => res.json({ ok: true }));

  r.get('/signup', (req, res) => sendPage(res, 200, { title: 'Criar conta', user: req.user, body: signupForm() }));

  r.post('/signup', async (req, res, next) => {
    try {
      const user = await createParticipant(req.body ?? {});
      setSessionCookie(res, await createSession(user.id));
      res.redirect(302, '/');
    } catch (err) {
      if (err instanceof ValidationError) {
        return sendPage(res, 422, { title: 'Criar conta', user: req.user, body: signupForm({ error: err.message, values: req.body }) });
      }
      next(err);
    }
  });

  r.get('/login', (req, res) => sendPage(res, 200, { title: 'Entrar', user: req.user, body: loginForm() }));

  r.post('/login', async (req, res, next) => {
    try {
      const user = await authenticate(req.body?.email, req.body?.password);
      if (!user) {
        return sendPage(res, 401, { title: 'Entrar', user: null, body: loginForm({ error: 'E-mail ou senha inválidos', email: req.body?.email }) });
      }
      setSessionCookie(res, await createSession(user.id));
      res.redirect(302, user.role === 'organizer' ? '/organizer/events' : '/');
    } catch (err) {
      next(err);
    }
  });

  r.post('/logout', async (req, res, next) => {
    try {
      await deleteSession(req.sessionToken);
      res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
      res.redirect(302, '/');
    } catch (err) {
      next(err);
    }
  });

  app.use(r);
}
