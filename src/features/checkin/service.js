import { tx } from '../../db.js';

export const CHECKIN_MSG = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  ok: 'Entrada liberada',
};

const out = (result) => ({ result, message: CHECKIN_MSG[result] });

/**
 * Check-in (R10), na ordem exata: inválido → evento cancelado → não confirmado → já utilizado → liberado.
 * A linha do ingresso fica travada (FOR UPDATE) para que duas leituras simultâneas do mesmo
 * código não liberem duas entradas.
 */
export async function checkIn(eventId, rawCode) {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!code) return out('invalid');
  return tx(async (client) => {
    const { rows } = await client.query(
      `SELECT t.id, t.status, t.checked_in, e.status AS event_status
       FROM tickets t JOIN events e ON e.id = t.event_id
       WHERE t.code = $1 AND t.event_id = $2
       FOR UPDATE OF t`,
      [code, String(eventId)],
    );
    const t = rows[0];
    if (!t) return out('invalid');
    if (t.event_status === 'cancelled') return out('event_cancelled');
    if (t.status !== 'confirmed') return out('not_confirmed');
    if (t.checked_in) return out('already_used');
    await client.query('UPDATE tickets SET checked_in = true, updated_at = now() WHERE id = $1', [t.id]);
    return out('ok');
  });
}
