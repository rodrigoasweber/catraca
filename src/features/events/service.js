import { query, tx } from '../../db.js';
import { newId } from '../../lib/ids.js';
import { parseReais } from '../../lib/money.js';
import { parseLocalDateTime } from '../../lib/dates.js';
import { occupiedSeats } from './seats.js';

export class EventError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

const MAX_PRICE_CENTS = 100_000_000; // cabe em integer do Postgres com folga

export const MSG = {
  pastDate: 'A data de início precisa estar no futuro',
  capacity: 'A lotação deve ser um número inteiro maior ou igual a 1',
  price: 'O preço deve ser maior que zero',
  priceFormat: 'Preço inválido: use reais, ex.: 100,00',
  priceMax: 'O preço máximo é R$ 1.000.000,00',
  cancelledEdit: 'Evento cancelado não pode ser editado',
  notDraft: 'Só é possível publicar um evento em rascunho',
};

/** Valida e normaliza a entrada do formulário (R01). */
export function validateEventInput(input) {
  const name = String(input.name ?? '').trim();
  const venue = String(input.venue ?? '').trim();
  if (!name) throw new EventError('Informe o nome');
  const startsAt = parseLocalDateTime(input.startsAt);
  if (!startsAt) throw new EventError('Informe a data e hora de início');
  if (startsAt.getTime() <= Date.now()) throw new EventError(MSG.pastDate);
  if (!venue) throw new EventError('Informe o local');
  const capStr = String(input.capacity ?? '').trim();
  if (!/^\d+$/.test(capStr) || Number(capStr) < 1 || Number(capStr) > 1_000_000) throw new EventError(MSG.capacity);
  const priceCents = parseReais(input.price);
  if (priceCents === null) throw new EventError(MSG.priceFormat);
  if (priceCents <= 0) throw new EventError(MSG.price);
  if (priceCents > MAX_PRICE_CENTS) throw new EventError(MSG.priceMax);
  return { name, venue, startsAt, capacity: Number(capStr), priceCents };
}

export async function createEvent(organizerId, input) {
  const v = validateEventInput(input);
  const id = newId('evt');
  await query(
    `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, organizerId, v.name, v.startsAt, v.venue, v.capacity, v.priceCents],
  );
  return id;
}

/** Edita com a linha do evento travada: lotação nunca abaixo das vagas ocupadas (R03). */
export async function updateEvent(organizerId, id, input) {
  return tx(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE',
      [id, organizerId],
    );
    const event = rows[0];
    if (!event) return null;
    if (event.status === 'cancelled') throw new EventError(MSG.cancelledEdit, 409);
    const v = validateEventInput(input);
    const occupied = await occupiedSeats(client, id);
    if (v.capacity < occupied) {
      throw new EventError(`A lotação não pode ser menor que as vagas ocupadas (${occupied})`);
    }
    await client.query(
      `UPDATE events SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6 WHERE id = $1`,
      [id, v.name, v.startsAt, v.venue, v.capacity, v.priceCents],
    );
    return true;
  });
}

export async function publishEvent(organizerId, id) {
  return tx(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE',
      [id, organizerId],
    );
    const event = rows[0];
    if (!event) return null;
    if (event.status === 'cancelled') throw new EventError('Evento cancelado não pode ser republicado', 409);
    if (event.status !== 'draft') throw new EventError(MSG.notDraft, 409);
    await client.query(`UPDATE events SET status = 'published', published_at = now() WHERE id = $1`, [id]);
    return true;
  });
}

/** R13: null tanto para inexistente quanto para evento de outro organizador. */
export async function getOwnedEvent(organizerId, id) {
  const { rows } = await query('SELECT * FROM events WHERE id = $1 AND organizer_id = $2', [id, organizerId]);
  return rows[0] ?? null;
}

export async function getEvent(id) {
  const { rows } = await query('SELECT * FROM events WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listOwnedEvents(organizerId) {
  const { rows } = await query('SELECT * FROM events WHERE organizer_id = $1 ORDER BY starts_at', [organizerId]);
  return rows;
}

/** R02: só publicado e não cancelado está à venda. */
export async function listOnSale() {
  const { rows } = await query(`SELECT * FROM events WHERE status = 'published' ORDER BY starts_at, id`);
  return rows;
}
