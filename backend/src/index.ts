import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { createLogger } from './config/logger.js';
import { closeBrowser } from './services/scraping.service.js';
import { seedDatabase } from './scripts/seedData.js';

const log = createLogger('server');

async function main() {
  await connectDb();

  if (env.seedOnStart) {
    await seedDatabase();
  }

  const app = createApp();

  const server = app.listen(env.port, () => {
    log.info(`Backend listening on ${env.backendUrl} (port ${env.port})`);
    log.info(`Frontend expected at ${env.frontendUrl}`);
  });

  const shutdown = async (signal: string) => {
    log.info(`Received ${signal}; shutting down…`);
    server.close();
    await closeBrowser().catch(() => void 0);
    await disconnectDb().catch(() => void 0);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  log.error('Fatal startup error', err);
  process.exit(1);
});
