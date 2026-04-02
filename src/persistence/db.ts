import { Pool, PoolClient } from 'pg';
import { config } from '../config/env';
import { logger } from '../utils/logger';

let pool: Pool | null = null;

export function isPostgresEnabled(): boolean {
  return !config.flags.postgresDisabled;
}

export function getPool(): Pool {
  if (config.flags.postgresDisabled) {
    throw new Error('PostgreSQL is disabled (POSTGRES_DISABLED=true)');
  }
  if (!pool) {
    pool = new Pool({
      connectionString: config.database.url,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    pool.on('error', (err: Error) => {
      logger.error('[DB] Unexpected pool error:', err.message);
      logger.error(
        '[DB] Tip: Run `brew services start postgresql@16` and `createdb screener_db`, ' +
        'or add POSTGRES_DISABLED=true to .env to run without PostgreSQL.',
      );
    });
  }
  return pool;
}

export async function query<T extends object = Record<string, unknown>>(
  sql: string,
  values?: unknown[],
): Promise<T[]> {
  if (config.flags.postgresDisabled) return [];
  const result = await getPool().query<T>(sql, values);
  return result.rows;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (config.flags.postgresDisabled) {
    // Provide a no-op client so callers don't need to branch
    const noop = {
      query: async () => ({ rows: [], rowCount: 0, command: '', oid: 0, fields: [] }),
      release: () => {},
    } as unknown as PoolClient;
    return fn(noop);
  }
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
