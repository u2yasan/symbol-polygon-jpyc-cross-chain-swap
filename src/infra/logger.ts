import pino, { type Logger } from 'pino';

let defaultLogger: Logger | undefined;

export function createLogger(level: string): Logger {
  return pino({
    level,
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

export function getLogger(): Logger {
  defaultLogger ??= createLogger(process.env.LOG_LEVEL ?? 'info');
  return defaultLogger;
}

export function createModuleLogger(module: string, swapId?: string): Logger {
  return getLogger().child({
    module,
    ...(swapId ? { swapId } : {}),
  });
}
