import mongoose from 'mongoose';
import { env } from './env.js';
import { createLogger } from './logger.js';

const log = createLogger('db');

let memoryServer: { stop: () => Promise<unknown> } | null = null;

/**
 * Connects to MongoDB. If MONGODB_URI is not set we spin up an ephemeral
 * in-memory MongoDB so the project is runnable out-of-the-box for demos.
 * Set MONGODB_URI in .env to persist data across restarts.
 */
export async function connectDb(): Promise<void> {
  let uri = env.mongoUri;

  if (!uri) {
    log.warn(
      'MONGODB_URI is empty — starting an in-memory MongoDB (data is NOT persisted).',
    );
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const mem = await MongoMemoryServer.create({
      instance: { dbName: env.mongoDbName },
    });
    memoryServer = mem;
    uri = mem.getUri();
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { dbName: env.mongoDbName });
  log.info(`Connected to MongoDB (db: ${env.mongoDbName})`);
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
