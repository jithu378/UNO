import dotenv from 'dotenv';

dotenv.config();

const NODE_ENVIRONMENTS = new Set(['development', 'test', 'production']);
const LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const MONGODB_SCHEME_PATTERN = /^mongodb(?:\+srv)?:\/\//i;
const CLIENT_IP_SOURCES = new Set(['socket', 'forwarded']);
// Forwarded-IP headers the server may trust when a validated proxy forwards
// the request. Must stay in sync with the allowlist in
// `src/middleware/clientIp.js`.
const FORWARDED_IP_HEADERS = new Set([
  'x-vercel-forwarded-for',
  'x-forwarded-for',
  'x-real-ip',
]);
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

function readClientIpSource(value) {
  if (value === undefined || value === null || value === '') return 'socket';
  const normalized = String(value).trim().toLowerCase();
  if (!CLIENT_IP_SOURCES.has(normalized)) {
    throw new Error(
      `CLIENT_IP_SOURCE must be one of ${[...CLIENT_IP_SOURCES].join(', ')} (received "${value}").`,
    );
  }
  return normalized;
}

function readClientIpHeader(value) {
  if (value === undefined || value === null || value === '') return 'x-vercel-forwarded-for';
  const header = String(value).trim().toLowerCase();
  if (!FORWARDED_IP_HEADERS.has(header)) {
    throw new Error(
      `CLIENT_IP_HEADER must be one of ${[...FORWARDED_IP_HEADERS].join(', ')} (received "${value}").`,
    );
  }
  return header;
}

/**
 * Reads the shared secret that authenticates requests forwarded by the Vercel
 * proxy. The value is never trimmed or normalized: it must match the header
 * value exactly, character for character.
 */
function readProxySecret(value) {
  if (value === undefined || value === null) return '';
  const secret = String(value);
  return secret;
}

function readProxyEnforce(value) {
  if (value === undefined || value === null || value === '') return false;
  const normalized = String(value).trim().toLowerCase();
  if (['0', 'false'].includes(normalized)) return false;
  if (['1', 'true'].includes(normalized)) return true;
  throw new Error(`PROXY_ENFORCE must be 0, 1, false, or true (received "${value}").`);
}

/**
 * Rejects unsafe combinations of the proxy-related variables so a
 * misconfigured deployment cannot start with forwarded-IP trust it cannot
 * authenticate.
 */
function validateProxyConfiguration({ isProduction, clientIpSource, proxySecret, proxyEnforce }) {
  if (proxyEnforce && !proxySecret) {
    throw new Error('PROXY_ENFORCE=true requires UMO_PROXY_SECRET to be configured.');
  }
  if (proxyEnforce && clientIpSource !== 'forwarded') {
    throw new Error('PROXY_ENFORCE=true requires CLIENT_IP_SOURCE=forwarded.');
  }
  if (isProduction && clientIpSource === 'forwarded' && !proxySecret) {
    throw new Error('CLIENT_IP_SOURCE=forwarded requires UMO_PROXY_SECRET when NODE_ENV=production.');
  }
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
  const isProduction = nodeEnvironment === 'production';
  const clientIpSource = readClientIpSource(source.CLIENT_IP_SOURCE);
  const clientIpHeader = readClientIpHeader(source.CLIENT_IP_HEADER);
  const proxySecret = readProxySecret(source.UMO_PROXY_SECRET);
  const proxyEnforce = readProxyEnforce(source.PROXY_ENFORCE);

  validateProxyConfiguration({ isProduction, clientIpSource, proxySecret, proxyEnforce });

  return Object.freeze({
    environment: nodeEnvironment,
    isProduction,
    port: readPort(source.PORT),
    logLevel: readLogLevel(source.LOG_LEVEL),
    trustProxy: readTrustProxy(source.TRUST_PROXY),
    publicOrigin,
    corsOrigins: readCorsOrigins(source.CORS_ORIGINS, publicOrigin, nodeEnvironment),
    mongoUri: readMongoUri(source.MONGODB_URI),
    clientIpSource,
    clientIpHeader,
    proxySecret,
    proxyEnforce,
  });
}

/**
 * Validated, immutable environment configuration.
 *
 * Deliberately fail-fast: a misconfigured deployment must not start.
 * MONGODB_URI is required in production; the startup sequence enforces that
 * (see server.js). Forwarded-IP trust (CLIENT_IP_SOURCE=forwarded) and proxy
 * enforcement (PROXY_ENFORCE) additionally require UMO_PROXY_SECRET, which is
 * validated here. Database credentials never leave this module unmasked.
 */
export const env = parseEnvironment(process.env);
