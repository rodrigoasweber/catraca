import { query } from './db.js';
import { hashPassword } from './features/accounts/service.js';

export const SEED_USERS = [
  { id: 'usr_orga', name: 'Organizador A', email: 'org.a@catraca.dev', role: 'organizer' },
  { id: 'usr_orgb', name: 'Organizador B', email: 'org.b@catraca.dev', role: 'organizer' },
  { id: 'usr_part', name: 'Participante Seed', email: 'participante@catraca.dev', role: 'participant' },
];
export const SEED_PASSWORD = 'catraca123';

/** Idempotente: pode rodar a cada subida sem erro nem duplicata. */
export async function seed() {
  for (const u of SEED_USERS) {
    await query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING`,
      [u.id, u.name, u.email, await hashPassword(SEED_PASSWORD), u.role],
    );
  }
}
