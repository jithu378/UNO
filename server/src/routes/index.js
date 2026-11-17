import { Router } from 'express';
import { API_VERSION } from '../config/constants.js';
import { healthRouter } from './health.routes.js';
import { createSessionRouter } from './session.routes.js';
import { createPlayerRouter } from './player.routes.js';
import { createUsernameRouter } from './username.routes.js';

export function buildApiRouter() {
  // Versioned API surface. Future domain routers (friends, rooms, matches)
  // mount inside `apiRouter`.
  const apiRouter = Router();

  apiRouter.use('/health', healthRouter);
  apiRouter.use('/sessions', createSessionRouter());
  apiRouter.use('/players', createPlayerRouter());
  apiRouter.use('/usernames', createUsernameRouter());

  const router = Router();

  // Unversioned alias for simple uptime/health-check configuration.
  router.use('/health', healthRouter);

  router.use(`/api/${API_VERSION}`, apiRouter);

  return router;
}
