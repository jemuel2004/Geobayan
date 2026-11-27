import pg from 'pg';
import { env } from '../config/env.js';

// Return BIGINT (count(*), bigserial ids) and NUMERIC as JS numbers. All values
// handled by GeoBayan stay well below Number.MAX_SAFE_INTEGER.
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));
pg.types.setTypeParser(1700, (v) => Number.parseFloat(v));

function sslOption(): pg.PoolConfig['ssl'] {
  if (env.DB_SSL === 'require') return true;
  if (env.DB_SSL === 'no-verify') return { rejectUnauthorized: false };
  return undefined;
}

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: env.DB_POOL_MAX,
  ssl: sslOption(),
  // Neon's connection strings ask for SCRAM channel binding (channel_binding=require); node-postgres does not read
  // that parameter from the URL, so switch it on here when the URL asks for it.
  enableChannelBinding: /[?&]channel_binding=require\b/i.test(env.DATABASE_URL),
  // Close idle connections before a serverless database (Neon) suspends and drops them.
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => {
  console.error('[db] unexpected error on idle client', err);
});

export type Queryable = pg.Pool | pg.PoolClient;

export function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
  client: Queryable = pool,
): Promise<pg.QueryResult<T>> {
  return client.query<T>(text, params);
}

export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
  client: Queryable = pool,
): Promise<T | null> {
  const result = await client.query<T>(text, params);
  return result.rows[0] ?? null;
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
