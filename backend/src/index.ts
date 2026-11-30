import { createServer } from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { createDependencies } from './wiring.js';
import { logger } from './lib/logger.js';

async function main(): Promise<void> {
  const deps = await createDependencies();
  const app = createApp(deps);
  const server = createServer(app);

  // SSE assistant responses are long-lived; disable Node's request timeout but
  // keep header/keep-alive timeouts bounded for regular requests.
  server.requestTimeout = 0;
  server.headersTimeout = 65_000;
  server.keepAliveTimeout = 65_000;

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, '0.0.0.0', () => resolve());
  });

  logger.info('server.started', {
    port: config.port,
    env: config.env,
    database: deps.db.driver,
    aiConfigured: deps.gemini.available,
    dataMode: config.dataMode,
    appOrigin: config.appOrigin,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server.shutdown_started', { signal });
    const force = setTimeout(() => {
      logger.error('server.shutdown_forced', { signal });
      process.exit(1);
    }, 10_000);
    force.unref();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      await deps.db.close();
    } catch (error) {
      logger.error('database.close_failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    clearTimeout(force);
    logger.info('server.shutdown_complete', { signal });
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.error('process.unhandled_rejection', {
      error: reason instanceof Error ? reason.message : String(reason),
    });
  });
  process.on('uncaughtException', (error) => {
    logger.error('process.uncaught_exception', { error: error.message, stack: error.stack });
    void shutdown('uncaughtException');
  });
}

main().catch((error) => {
  logger.error('server.start_failed', {
    error: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exit(1);
});
