import { query, tx } from '../../db.js';
import { newId, newTicketCode } from '../../lib/ids.js';
import { occupiedSeats } from '../events/seats.js';
import { enqueue } from './gateway.js';

export class PurchaseError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // invalid_request | event_not_available | sold_out
  }
}

export const CARD_RE = /^\d{16}$/;

/**
 * Compra de um ingresso (R06). Nasce pending, ocupa vaga e retorna sem esperar o gateway.
 * R07: a linha do evento fica travada (FOR UPDATE) durante contagem + insert, então compras
 * simultâneas do mesmo evento são serializadas e as ocupadas nunca passam da lotação.
 */
export async function purchase({ eventId, channel, userId = null, buyerEmail = null, cardNumber }) {
  if (typeof cardNumber !== 'string' || !CARD_RE.test(cardNumber)) throw new PurchaseError('invalid_request');
  return tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM events WHERE id = $1 FOR UPDATE', [String(eventId)]);
    const event = rows[0];
    if (!event || event.status !== 'published') throw new PurchaseError('event_not_available');
    const occupied = await occupiedSeats(client, event.id);
    if (occupied >= event.capacity) throw new PurchaseError('sold_out');

    const ticketId = newId('tkt');
    let code;
    for (let attempt = 0; ; attempt++) {
      code = newTicketCode();
      await client.query('SAVEPOINT ins');
      try {
        await client.query(
          `INSERT INTO tickets (id, event_id, code, status, price_cents, channel, user_id, buyer_email, card_last4)
           VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, $8)`,
          [ticketId, event.id, code, event.price_cents, channel, userId, buyerEmail, cardNumber.slice(-4)],
        );
        break;
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT ins');
        if (err.code !== '23505' || attempt >= 5) throw err; // colisão de código: tenta outro
      }
    }
    await enqueue(client, ticketId, cardNumber);
    return { ticketId, code, status: 'pending' };
  });
}

/**
 * Resposta do gateway (R08). Só altera ingresso ainda pendente: resposta que chegue depois
 * de um cancelamento (R11) não muda nada.
 */
export async function applyGatewayResult(client, ticketId, approved) {
  const { rowCount } = await client.query(
    `UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`,
    [ticketId, approved ? 'confirmed' : 'declined'],
  );
  return rowCount === 1;
}

export async function listTicketsForUser(userId) {
  const { rows } = await query(
    `SELECT t.id, t.code, t.status, t.checked_in, t.created_at, e.name AS event_name, e.starts_at
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1 ORDER BY t.created_at DESC`,
    [userId],
  );
  return rows;
}

export async function getTicket(ticketId) {
  const { rows } = await query('SELECT * FROM tickets WHERE id = $1', [String(ticketId)]);
  return rows[0] ?? null;
}
