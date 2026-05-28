type Level = 'info' | 'warn' | 'error' | 'debug';

function emit(level: Level, scope: string, msg: string, meta?: unknown) {
  const ts = new Date().toISOString();
  const prefix = `[${ts}] ${level.toUpperCase()} (${scope})`;
  if (meta !== undefined) {
    // eslint-disable-next-line no-console
    console[level === 'debug' ? 'log' : level](prefix, msg, meta);
  } else {
    // eslint-disable-next-line no-console
    console[level === 'debug' ? 'log' : level](prefix, msg);
  }
}

export function createLogger(scope: string) {
  return {
    info: (msg: string, meta?: unknown) => emit('info', scope, msg, meta),
    warn: (msg: string, meta?: unknown) => emit('warn', scope, msg, meta),
    error: (msg: string, meta?: unknown) => emit('error', scope, msg, meta),
    debug: (msg: string, meta?: unknown) => emit('debug', scope, msg, meta),
  };
}
