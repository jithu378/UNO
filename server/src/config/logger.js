import { env } from './env.js';

const LEVEL_WEIGHTS = { debug: 10, info: 20, warn: 30, error: 40 };
const currentLevel = LEVEL_WEIGHTS[env.logLevel] ?? LEVEL_WEIGHTS.info;

function write(level, message, meta) {
  if ((LEVEL_WEIGHTS[level] ?? LEVEL_WEIGHTS.info) < currentLevel) return;
  const entry = {
    time: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message, meta = {}) => write('debug', message, meta),
  info: (message, meta = {}) => write('info', message, meta),
  warn: (message, meta = {}) => write('warn', message, meta),
  error: (message, meta = {}) => write('error', message, meta),
};
