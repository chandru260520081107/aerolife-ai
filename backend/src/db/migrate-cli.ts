import { createDatabase } from './index.js';
import { runMigrations } from './migrate.js';
import { logger } from '../lib/logger.js';

const db = await createDatabase();
try {
  const result = await runMigrations(db);
  logger.info('database.migrate_complete', { applied: result.applied });
} finally {
  await db.close();
}
