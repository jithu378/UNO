import express from 'express';
import { env } from './config/env.js';
import { BODY_LIMIT } from './config/constants.js';
import { securityMiddleware } from './middleware/security.js';
import { requestContext } from './middleware/requestContext.js';
import { notFoundHandler, errorHandler } from './middleware/errors.js';
import { buildApiRouter } from './routes/index.js';

/**
 * Creates the Express application without binding a listener, so it can be
 * imported directly by tests.
 */
export function createApp() {
  const app = express();

  if (env.trustProxy) {
    // Render terminates TLS in front of Node; trust the first hop so
    // forwarded protocol/client info is honoured in later phases.
    app.set('trust proxy', env.trustProxy);
  }

  app.use(securityMiddleware());
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(requestContext);

  app.use(buildApiRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
