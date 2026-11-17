import { Router } from 'express';
import { API_VERSION } from '../config/constants.js';
import { healthRouter } from './health.routes.js';

// Versioned API surface. Future domain routers (accounts, profiles,
// usernames, friends, rooms, matches) mount inside `apiRouter`.
const apiRouter = Router();

apiRouter.use('/health', healthRouter);

export function buildApiRouter() {
  const router = Router();

  // Unversioned alias for simple uptime/health-check configuration.
  router.use('/health', healthRouter);

  router.use(`/api/${API_VERSION}`, apiRouter);

  return router;
}
