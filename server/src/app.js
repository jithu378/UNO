import express from 'express';
import { env } from './config/env.js';
import { BODY_LIMIT } from './config/constants.js';
import { securityMiddleware } from './middleware/security.js';
import { requestContext } from './middleware/requestContext.js';
import { clientIpResolver } from './middleware/clientIp.js';
import { corsMiddleware } from './middleware/cors.js';
import { requireSameOrigin } from './middleware/csrf.js';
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
    // forwarded protocol info (`req.protocol`, `req.secure`) is honoured.
    // Trust-proxy hop counting is transport-level only: `req.ip`/`req.ips`
    // are never used as rate-limit identity — see `middleware/clientIp.js`.
    app.set('trust proxy', env.trustProxy);
  }

  app.use(securityMiddleware());
  app.use(requestContext);

  // Resolves `req.clientIp` (the validated rate-limit identity) before any
  // rate limiter runs. When proxy enforcement is enabled, requests without a
  // valid proxy secret are rejected here; `/health` stays directly reachable
  // for Render health checks.
  app.use(clientIpResolver);

  // Credentialed CORS must run before the JSON parser so preflight requests
  // are answered without touching a request body.
  app.use(corsMiddleware);
  app.use(express.json({ limit: BODY_LIMIT }));

  // CSRF guard for all state-changing requests, before any route runs.
  app.use(requireSameOrigin);

  app.use(buildApiRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
