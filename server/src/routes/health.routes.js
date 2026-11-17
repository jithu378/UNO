import { Router } from 'express';
import { SERVICE_NAME } from '../config/constants.js';
import { env } from '../config/env.js';

/**
 * Liveness probe for uptime monitors and Render health checks.
 *
 * Deliberately dependency-free: it reports process health only.
 * Readiness checks for MongoDB/realtime will be added with those phases.
 */
export function healthHandler(_req, res) {
  res.status(200).json({
    data: {
      status: 'ok',
      service: SERVICE_NAME,
      environment: env.environment,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    meta: {
      requestId: res.locals.requestId,
    },
  });
}

export const healthRouter = Router();

healthRouter.get('/', healthHandler);
