import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDB, disconnectDB, redactSecrets } from './config/db.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp();
const server = http.createServer(app);

// Future integration point: attach Socket.IO to this same `server` so REST
// and realtime share one listener and port.

let isShuttingDown = false;

async function startDatabase() {
  if (!env.mongoUri) {
    if (env.isProduction) {
      logger.error('MONGODB_URI is required when NODE_ENV=production; refusing to start.');
      process.exit(1);
    }
    logger.warn('MONGODB_URI is not configured; starting without a database connection.');
    return;
  }

  try {
    await connectDB();
  } catch (error) {
    // connectDB's connection events are suppressed during the initial
    // attempt, so this is the single, sanitized failure log.
    logger.error('Startup aborted: the MongoDB connection failed.', {
      reason: redactSecrets(error?.message ?? 'unknown error'),
    });
    process.exit(1);
  }
}

function closeHttpServer() {
  return new Promise((resolve) => {
    server.close(resolve);
  });
}

async function disconnectDatabase() {
  try {
    await disconnectDB();
  } catch (error) {
    logger.warn('Database disconnection reported an error during shutdown.', {
      reason: redactSecrets(error?.message ?? 'unknown error'),
    });
  }
}

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.warn('Shutdown signal received; closing server.', { signal });

  // Force exit if connections do not drain in time.
  const forceExitTimer = setTimeout(() => {
    logger.error('Shutdown timed out; forcing exit.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  await closeHttpServer();
  await disconnectDatabase();

  clearTimeout(forceExitTimer);
  logger.info('Shutdown complete.');
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection.', {
    reason: reason instanceof Error
      ? { message: redactSecrets(reason.message), stack: reason.stack }
      : redactSecrets(reason),
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception; exiting.', {
    message: redactSecrets(error?.message ?? 'unknown error'),
    stack: error?.stack,
  });
  process.exit(1);
});

async function start() {
  await startDatabase();
  server.listen(env.port, '0.0.0.0', () => {
    logger.info('UMO backend listening', {
      port: env.port,
      environment: env.environment,
    });
  });
}

start().catch((error) => {
  logger.error('Fatal startup error.', {
    message: redactSecrets(error?.message ?? 'unknown error'),
  });
  process.exit(1);
});
