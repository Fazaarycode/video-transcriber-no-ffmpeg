import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createApiContainer } from './container.js';
import { migrate } from './db/database.js';
import { createLogger } from './shared/logger.js';

/** HTTP API entry point. */
async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel, 'api');
  const { db, appDeps } = createApiContainer(config, logger);

  await migrate(db, logger);

  const server = createApp(appDeps).listen(config.port, () => {
    logger.info({ port: config.port, storage: config.storage.driver }, 'API listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down API');
    server.close(() => {
      void db.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
