import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { query } from '../../db.js';
import { newId, newToken } from '../../lib/ids.js';

const scrypt = promisify(scryptCb);
const SESSION_DAYS = 7;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 32);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [, salt, hex] = String(stored).split('$');
  if (!salt || !hex) return false;
  const hash = await scrypt(password, salt, 32);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === hash.length && timingSafeEqual(expected, hash);
}

export class ValidationError extends Error {}

/** Cria conta de participante (organizadores só vêm da seed). */
export async function createParticipant({ name, email, password }) {
  name = String(name ?? '').trim();
  email = String(email ?? '').trim().toLowerCase();
  password = String(password ?? '');
  if (!name) throw new ValidationError('Informe o nome');
  if (!EMAIL_RE.test(email)) throw new ValidationError('E-mail inválido');
  if (password.length < 6) throw new ValidationError('A senha precisa ter pelo menos 6 caracteres');
  const id = newId('usr');
  const passwordHash = await hashPassword(password);
  const { rowCount } = await query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')
     ON CONFLICT (lower(email)) DO NOTHING`,
    [id, name, email, passwordHash],
  );
  if (rowCount === 0) throw new ValidationError('E-mail já cadastrado');
  return { id, name, email, role: 'participant' };
}

export async function authenticate(email, password) {
  const { rows } = await query('SELECT * FROM users WHERE lower(email) = lower($1)', [String(email ?? '').trim()]);
  const user = rows[0];
  if (!user || !(await verifyPassword(String(password ?? ''), user.password_hash))) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export async function createSession(userId) {
  const token = newToken();
  await query(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [token, userId],
  );
  return token;
}

export async function findSessionUser(token) {
  if (!token) return null;
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > now()`,
    [token],
  );
  return rows[0] ?? null;
}

export async function deleteSession(token) {
  if (token) await query('DELETE FROM sessions WHERE token = $1', [token]);
}
