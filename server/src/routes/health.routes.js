import { Router } from 'express';
import { SERVICE_NAME } from '../config/constants.js';
import { env } from '../config/env.js';
import { getDatabaseStatus } from '../config/db.js';

/**
 * Liveness probe for uptime monitors and Render health checks.
 *
 * Reports process health only; the database field is informational and
 * never includes connection details. Returns 200 while the process is
 * alive, even if the database is temporarily unavailable.
 */
export function healthHandler(_req, res) {
  res.status(200).json({
    data: {
      status: 'ok',
      service: SERVICE_NAME,
      environment: env.environment,
      database: getDatabaseStatus(),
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
