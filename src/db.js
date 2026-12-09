import pg from 'pg';

const { Pool, types } = pg;
// COUNT(*) e SUM() voltam como bigint (string); converte para number.
types.setTypeParser(20, (v) => Number(v));

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://catraca:catraca@localhost:5432/catraca',
  max: 20,
});

export function query(text, params) {
  return pool.query(text, params);
}

/** Executa fn(client) numa transação; faz rollback em erro. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
