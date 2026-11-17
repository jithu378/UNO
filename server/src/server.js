import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

const app = createApp();
const server = http.createServer(app);

// Future integration point: attach Socket.IO to this same `server` once the
// MongoDB persistence layer exists. The HTTP server is created separately
// from the Express app so REST and realtime share one listener and port.

server.listen(env.port, '0.0.0.0', () => {
  logger.info('UMO backend listening', {
    port: env.port,
    environment: env.environment,
  });
});

const SHUTDOWN_TIMEOUT_MS = 10_000;

function shutdown(signal) {
  logger.warn('Shutdown signal received; closing server.', { signal });
  server.close(() => {
    logger.info('Server closed.');
    process.exit(0);
  });
  // Force exit if connections do not drain in time.
  setTimeout(() => {
    logger.error('Shutdown timed out; forcing exit.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection.', {
    reason: reason instanceof Error
      ? { message: reason.message, stack: reason.stack }
      : reason,
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception; exiting.', {
    message: error?.message,
    stack: error?.stack,
  });
  process.exit(1);
});
