import dotenv from 'dotenv';

dotenv.config();

const NODE_ENVIRONMENTS = new Set(['development', 'test', 'production']);
const LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);

function readPort(value) {
  if (value === undefined || value === null || value === '') return 3001;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535 (received "${value}").`);
  }
  return port;
}

function readNodeEnvironment(value) {
  const environment = value === undefined || value === null || value === ''
    ? 'development'
    : String(value).trim().toLowerCase();
  if (!NODE_ENVIRONMENTS.has(environment)) {
    throw new Error(`NODE_ENV must be one of ${[...NODE_ENVIRONMENTS].join(', ')} (received "${value}").`);
  }
  return environment;
}

function readLogLevel(value) {
  const level = value === undefined || value === null || value === ''
    ? 'info'
    : String(value).trim().toLowerCase();
  if (!LOG_LEVELS.has(level)) {
    throw new Error(`LOG_LEVEL must be one of ${[...LOG_LEVELS].join(', ')} (received "${value}").`);
  }
  return level;
}

function readTrustProxy(value) {
  if (value === undefined || value === null || value === '') return 1;
  const normalized = String(value).trim().toLowerCase();
  if (['0', 'false'].includes(normalized)) return 0;
  if (['1', 'true'].includes(normalized)) return 1;
  throw new Error(`TRUST_PROXY must be 0, 1, false, or true (received "${value}").`);
}

function readPublicOrigin(value) {
  const origin = value === undefined || value === null ? '' : String(value).trim();
  if (!origin) return '';
  let url;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`PUBLIC_ORIGIN must be an absolute http(s) origin (received "${value}").`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`PUBLIC_ORIGIN must use http or https (received "${value}").`);
  }
  return origin.replace(/\/+$/, '');
}

/**
 * Validated, immutable environment configuration.
 *
 * Deliberately fail-fast: a misconfigured deployment must not start.
 * Database and realtime variables are intentionally not required yet and
 * will be validated when those integration phases begin.
 */
const nodeEnvironment = readNodeEnvironment(process.env.NODE_ENV);

export const env = Object.freeze({
  environment: nodeEnvironment,
  isProduction: nodeEnvironment === 'production',
  port: readPort(process.env.PORT),
  logLevel: readLogLevel(process.env.LOG_LEVEL),
  trustProxy: readTrustProxy(process.env.TRUST_PROXY),
  publicOrigin: readPublicOrigin(process.env.PUBLIC_ORIGIN),
});
