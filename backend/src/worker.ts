import { loadConfig } from './config/env.js';
import { createWorkerContainer } from './container.js';
import { migrate } from './db/database.js';
import { createLogger } from './shared/logger.js';

/** Background transcription worker entry point (runs as its own container). */
async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config.logLevel, 'worker');
  const { db, worker } = createWorkerContainer(config, logger);

  await migrate(db, logger);
  await worker.start();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down worker');
    setTimeout(() => process.exit(1), 60_000).unref();
    await worker.stop();
    await db.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
