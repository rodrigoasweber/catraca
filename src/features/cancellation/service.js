import { tx } from '../../db.js';
import { EventError } from '../events/service.js';

export const MSG_NOT_PUBLISHED = 'Só é possível cancelar um evento publicado';

/**
 * Cancela um evento publicado (R11), numa única transação.
 * A linha do evento fica travada (FOR UPDATE) — a mesma trava das compras —, então nenhuma
 * compra entra entre a mudança de status e a atualização dos ingressos.
 * Retorna null para inexistente ou de outro organizador (R13).
 */
export async function cancelEvent(organizerId, eventId) {
  return tx(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE',
      [String(eventId), organizerId],
    );
    const event = rows[0];
    if (!event) return null;
    if (event.status !== 'published') throw new EventError(MSG_NOT_PUBLISHED, 409);
    await client.query(
      `UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
      [event.id],
    );
    // Confirmados → estornados; pendentes → cancelados. Resposta tardia do gateway só altera
    // pending (applyGatewayResult), então não muda mais nada.
    const { rowCount } = await client.query(
      `UPDATE tickets
         SET status = CASE status WHEN 'confirmed' THEN 'refunded' WHEN 'pending' THEN 'cancelled' END,
             updated_at = now()
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [event.id],
    );
    return { eventId: event.id, ticketsUpdated: rowCount };
  });
}
