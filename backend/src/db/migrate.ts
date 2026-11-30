import { readFile, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from './index.js';
import { logger } from '../lib/logger.js';

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(here, 'migrations');

export async function runMigrations(db: Database): Promise<{ applied: string[] }> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const files = (await readdir(MIGRATIONS_DIR))
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const existing = await db.query<{ id: string }>('SELECT id FROM schema_migrations');
  const applied = new Set(existing.map((row) => row.id));

  if (db.driver === 'postgres') {
    // Prevent two Cloud Run instances from racing the same migration.
    await db.query(`SELECT pg_advisory_lock(hashtext('aerolife_schema_migrations'))`);
  }

  const newlyApplied: string[] = [];
  try {
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(resolve(MIGRATIONS_DIR, file), 'utf8');
      await db.transaction(async (tx) => {
        await tx.exec(sql);
        await tx.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
      });
      newlyApplied.push(file);
      logger.info('database.migration_applied', { file });
    }
  } finally {
    if (db.driver === 'postgres') {
      await db.query(`SELECT pg_advisory_unlock(hashtext('aerolife_schema_migrations'))`);
    }
  }

  if (newlyApplied.length === 0) {
    logger.info('database.migrations_current', { count: files.length });
  }
  return { applied: newlyApplied };
}
