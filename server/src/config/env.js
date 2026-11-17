import dotenv from 'dotenv';

dotenv.config();

const NODE_ENVIRONMENTS = new Set(['development', 'test', 'production']);
const LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const MONGODB_SCHEME_PATTERN = /^mongodb(?:\+srv)?:\/\//i;
const DEFAULT_DEVELOPMENT_ORIGINS = Object.freeze([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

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

function readMongoUri(value) {
  const uri = value === undefined || value === null ? '' : String(value).trim();
  if (!uri) return '';
  if (!MONGODB_SCHEME_PATTERN.test(uri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  }
  return uri;
}

function readOriginList(value, label) {
  const raw = value === undefined || value === null ? '' : String(value).trim();
  if (!raw) return [];

  return raw.split(',').map(part => part.trim()).filter(Boolean).map(part => {
    let url;
    try {
      url = new URL(part);
    } catch {
      throw new Error(`${label} entries must be absolute http(s) origins (received "${part}").`);
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`${label} entries must use http or https (received "${part}").`);
    }
    return url.origin;
  });
}

/**
 * Exact origins allowed to send credentialed cross-origin requests.
 *
 * Combines `CORS_ORIGINS` with `PUBLIC_ORIGIN`. Outside production, the Vite
 * development servers are allowed by default so local development works
 * without extra configuration.
 */
function readCorsOrigins(value, publicOrigin, environment) {
  const origins = new Set(readOriginList(value, 'CORS_ORIGINS'));

  if (publicOrigin) {
    origins.add(new URL(publicOrigin).origin);
  }

  if (origins.size === 0 && environment !== 'production') {
    for (const origin of DEFAULT_DEVELOPMENT_ORIGINS) origins.add(origin);
  }

  return Object.freeze([...origins]);
}

/**
 * Pure environment parser. Exported so tests can validate configuration
 * handling without touching the real process environment.
 */
export function parseEnvironment(source = {}) {
  const nodeEnvironment = readNodeEnvironment(source.NODE_ENV);
  const publicOrigin = readPublicOrigin(source.PUBLIC_ORIGIN);
  return Object.freeze({
    environment: nodeEnvironment,
    isProduction: nodeEnvironment === 'production',
    port: readPort(source.PORT),
    logLevel: readLogLevel(source.LOG_LEVEL),
    trustProxy: readTrustProxy(source.TRUST_PROXY),
    publicOrigin,
    corsOrigins: readCorsOrigins(source.CORS_ORIGINS, publicOrigin, nodeEnvironment),
    mongoUri: readMongoUri(source.MONGODB_URI),
  });
}

/**
 * Validated, immutable environment configuration.
 *
 * Deliberately fail-fast: a misconfigured deployment must not start.
 * MONGODB_URI is required in production; the startup sequence enforces that
 * (see server.js). Database credentials never leave this module unmasked.
 */
export const env = parseEnvironment(process.env);
