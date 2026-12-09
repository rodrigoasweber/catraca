import { query } from '../../db.js';
import { availableSeats } from '../events/seats.js';

/**
 * Painel do evento (R12). Conta vendas da vitrine e da API igualmente (não filtra canal).
 * Receita = soma do preço gravado em cada ingresso confirmado (preço vigente na compra, R03);
 * estornados nunca entram na receita.
 */
export async function getDashboard(event) {
  const { rows } = await query(
    `SELECT
       count(*) FILTER (WHERE status = 'confirmed')                AS confirmed,
       count(*) FILTER (WHERE status = 'pending')                  AS pending,
       count(*) FILTER (WHERE status = 'confirmed' AND checked_in) AS checkins,
       count(*) FILTER (WHERE status = 'refunded')                 AS refunded,
       coalesce(sum(price_cents) FILTER (WHERE status = 'confirmed'), 0) AS revenue_cents
     FROM tickets WHERE event_id = $1`,
    [event.id],
  );
  const m = rows[0];
  return {
    confirmed: m.confirmed,
    pending: m.pending,
    checkins: m.checkins,
    available: availableSeats(event, m.confirmed + m.pending),
    revenueCents: m.revenue_cents,
    refunded: m.refunded,
  };
}
