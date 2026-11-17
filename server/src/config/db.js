import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

const MONGODB_SCHEME_PATTERN = /^mongodb(?:\+srv)?:\/\//i;
const CREDENTIAL_PATTERN = /\/\/[^\s/:@]+:[^\s/@]+@/g;
const CONNECT_TIMEOUT_MS = 10_000;
const MAX_POOL_SIZE = 10;

let connectAttempt = null;
let listenersAttached = false;
let intentionalDisconnect = false;

/**
 * Masks any embedded credentials in arbitrary text so nothing sensitive can
 * reach the logs, even inside driver error messages.
 */
export function redactSecrets(text) {
  return String(text).replace(CREDENTIAL_PATTERN, '///<credentials-redacted>@');
}

/**
 * Builds a log-safe descriptor (scheme + host + database name) for a
 * MongoDB URI. Credentials are never included.
 */
export function describeConnection(uri) {
  try {
    const url = new URL(uri);
    const database = url.pathname && url.pathname !== '/' ? url.pathname : '';
    return `${url.protocol}//<credentials-redacted>@${url.host}${database}`;
  } catch {
    return redactSecrets(uri);
  }
}

function logConnectionError(error) {
  logger.error('MongoDB connection error.', {
    descriptor: describeConnection(env.mongoUri),
    name: error?.name,
    code: error?.code,
    message: redactSecrets(error?.message ?? 'unknown error'),
  });
}

function attachConnectionLogging() {
  if (listenersAttached) return;
  listenersAttached = true;

  const connection = mongoose.connection;

  connection.on('connected', () => {
    logger.info('MongoDB connected.', { descriptor: describeConnection(env.mongoUri) });
  });

  connection.on('disconnected', () => {
    // Initial connection failures are logged by the caller; a clean shutdown
    // disconnect is logged by disconnectDB().
    if (connectAttempt || intentionalDisconnect) return;
    logger.warn('MongoDB connection lost. Mongoose will retry automatically.');
  });

  connection.on('error', (error) => {
    // Skip while the initial connect attempt is in flight; its error is
    // surfaced (and logged) by the awaiting caller instead.
    if (connectAttempt) return;
    logConnectionError(error);
  });
}

/**
 * Connects to MongoDB.
 *
 * Mongoose drives automatic reconnection for transient drops after the
 * initial connection succeeds. The initial connection must succeed for the
 * process to be considered started.
 *
 * `options.uri` and `options.serverSelectionTimeoutMS` exist for tests only.
 */
export async function connectDB(options = {}) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectAttempt) return connectAttempt;

  const uri = options.uri !== undefined ? options.uri : env.mongoUri;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured; the database connection is unavailable.');
  }
  if (!MONGODB_SCHEME_PATTERN.test(uri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  }

  attachConnectionLogging();

  connectAttempt = mongoose.connect(uri, {
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? CONNECT_TIMEOUT_MS,
    maxPoolSize: MAX_POOL_SIZE,
    appName: 'umo-backend',
  });

  try {
    await connectAttempt;
    return mongoose.connection;
  } finally {
    connectAttempt = null;
  }
}

/**
 * Disconnects cleanly. Used during graceful server shutdown.
 * Resolves immediately when no connection is open.
 */
export async function disconnectDB() {
  if (mongoose.connection.readyState === 0) return;
  intentionalDisconnect = true;
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected cleanly.');
  } finally {
    intentionalDisconnect = false;
  }
}

/** Raw driver connection state, for diagnostics and tests. */
export function getConnectionState() {
  const readyState = mongoose.connection.readyState;
  return {
    readyState,
    connected: readyState === 1,
  };
}

/**
 * Database status for the health endpoint: one of
 * 'connected' | 'unavailable' | 'not_configured'.
 */
export function getDatabaseStatus() {
  if (!env.mongoUri) return 'not_configured';
  return mongoose.connection.readyState === 1 ? 'connected' : 'unavailable';
}
