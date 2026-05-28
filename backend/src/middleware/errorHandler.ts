import type { NextFunction, Request, Response } from 'express';
import { createLogger } from '../config/logger.js';

const log = createLogger('http');

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = err instanceof Error ? err.message : 'Internal server error';
  log.error('Request failed', message);
  res.status(500).json({ error: message });
}
