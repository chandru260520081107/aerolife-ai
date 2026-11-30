import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';

export interface Database {
  readonly driver: 'postgres' | 'pglite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrapPg(client: pg.Pool | pg.PoolClient): Database {
  const run = async <T>(sql: string, params?: unknown[]): Promise<T[]> => {
    const result = await client.query(sql, params as unknown[] | undefined);
    return result.rows as T[];
  };
  return {
    driver: 'postgres',
    query: run,
    async exec(sql) {
      await client.query(sql);
    },
    async transaction(fn) {
      if (!('release' in client)) {
        // Already a transaction-scoped client (should not happen in practice).
        return fn(wrapPg(client));
      }
      await client.query('BEGIN');
      try {
        const result = await fn(wrapPg(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    },
    async close() {
      if ('release' in client) client.release();
      else await client.end();
    },
  };
}

export async function createDatabase(): Promise<Database> {
  if (config.databaseUrl) {
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: config.isProduction ? { rejectUnauthorized: true } : undefined,
    });
    await pool.query('SELECT 1');
    logger.info('database.connected', { driver: 'postgres' });
    const db = wrapPg(pool);
    return {
      ...db,
      async transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          return await wrapPg(client).transaction(fn);
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };
  }

  const pglite = new PGlite(config.pgliteDir === ':memory:' ? 'memory://' : config.pgliteDir);
  await pglite.waitReady;
  logger.info('database.connected', { driver: 'pglite', dir: config.pgliteDir });

  const db: Database = {
    driver: 'pglite',
    async query<T>(sql: string, params?: unknown[]) {
      const result = await pglite.query<T>(sql, params as unknown[] | undefined);
      return result.rows;
    },
    async exec(sql) {
      await pglite.exec(sql);
    },
    async transaction<T>(fn: (tx: Database) => Promise<T>) {
      return pglite.transaction(async (tx) => {
        const scoped: Database = {
          driver: 'pglite',
          async query<U>(sql: string, params?: unknown[]) {
            const result = await tx.query<U>(sql, params as unknown[] | undefined);
            return result.rows;
          },
          async exec(sql) {
            await tx.exec(sql);
          },
          transaction: (inner) => inner(scoped),
          async close() {},
        };
        return fn(scoped);
      });
    },
    async close() {
      await pglite.close();
    },
  };
  return db;
}
