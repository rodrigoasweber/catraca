// R05: vagas ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas (0 se cancelado).
import { query } from '../../db.js';

export const OCCUPYING_STATUSES = ['pending', 'confirmed'];

/** Conta vagas ocupadas. Use o client da transação que travou o evento. */
export async function occupiedSeats(client, eventId) {
  const { rows } = await client.query(
    `SELECT count(*) AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return rows[0].n;
}

export function availableSeats(event, occupied) {
  if (event.status === 'cancelled') return 0;
  return Math.max(0, event.capacity - occupied);
}

/** Anexa occupied/available a uma lista de eventos com uma única query. */
export async function withSeats(events) {
  if (!events.length) return [];
  const { rows } = await query(
    `SELECT event_id, count(*) AS n FROM tickets
     WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed') GROUP BY event_id`,
    [events.map((e) => e.id)],
  );
  const byId = new Map(rows.map((r) => [r.event_id, r.n]));
  return events.map((e) => {
    const occupied = byId.get(e.id) ?? 0;
    return { ...e, occupied, available: availableSeats(e, occupied) };
  });
}
