// Gateway de pagamento simulado (modo padrão). Responde de forma assíncrona conforme o final do cartão.
import { randomInt } from 'node:crypto';
import { pool } from '../../db.js';

const FAST = [2000, 5000];
// Margem para que a resposta *percebida* (atraso + polling do worker + requisição) fique dentro
// da faixa da tabela: o atraso é sorteado em [min, max - MARGIN_MS], ainda dentro de [min, max].
const MARGIN_MS = 500;
const SLOW = [30000, 40000];

/** Tabela da fundadora: final do cartão → { approved, minMs, maxMs }. */
export function decide(cardNumber) {
  const last4 = String(cardNumber).slice(-4);
  switch (last4) {
    case '0001': return { approved: true, minMs: FAST[0], maxMs: FAST[1] };
    case '0002': return { approved: false, minMs: FAST[0], maxMs: FAST[1] };
    case '0003': return { approved: true, minMs: SLOW[0], maxMs: SLOW[1] };
    case '0004': return { approved: false, minMs: SLOW[0], maxMs: SLOW[1] };
    default: return { approved: false, minMs: FAST[0], maxMs: FAST[1] };
  }
}

export function delayScale() {
  const s = Number(process.env.GATEWAY_DELAY_SCALE ?? '1');
  return Number.isFinite(s) && s >= 0 ? s : 1;
}

/** Envia a autorização ao gateway, dentro da transação da compra (a resposta vem depois). */
export async function enqueue(client, ticketId, cardNumber) {
  const d = decide(cardNumber);
  const delayMs = Math.round(randomInt(d.minMs, d.maxMs - MARGIN_MS + 1) * delayScale());
  await client.query(
    `INSERT INTO gateway_jobs (ticket_id, approved, due_at)
     VALUES ($1, $2, now() + make_interval(secs => $3::double precision / 1000))`,
    [ticketId, d.approved, delayMs],
  );
}

/**
 * Entrega as respostas vencidas a onResult(ticketId, approved) — como um webhook.
 * SKIP LOCKED permite mais de um worker sem entregar duas vezes.
 */
export async function deliverDue(onResult, limit = 50) {
  const client = await pool.connect();
  let delivered = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT ticket_id, approved FROM gateway_jobs
       WHERE processed_at IS NULL AND due_at <= now()
       ORDER BY due_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
      [limit],
    );
    for (const job of rows) {
      await onResult(client, job.ticket_id, job.approved);
      await client.query('UPDATE gateway_jobs SET processed_at = now() WHERE ticket_id = $1', [job.ticket_id]);
      delivered += 1;
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return delivered;
}

/** Inicia o worker; retorna a função que o para. */
export function startGatewayWorker(onResult, intervalMs = Number(process.env.GATEWAY_POLL_MS ?? 100)) {
  let running = false;
  let current = Promise.resolve();
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    let done;
    current = new Promise((r) => { done = r; });
    try {
      // Uma resposta por transação: o worker nunca segura mais de um ingresso travado
      // (evita deadlock com o cancelamento, que trava vários ingressos do evento).
      while ((await deliverDue(onResult, 1)) > 0) { /* drena */ }
    } catch (err) {
      console.error('gateway worker:', err.message);
    } finally {
      running = false;
      done();
    }
  }, intervalMs);
  // Para o timer e devolve uma promise que resolve quando o ciclo em andamento termina.
  return () => { clearInterval(timer); return current; };
}
