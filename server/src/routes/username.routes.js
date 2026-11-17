import { Router } from 'express';
import {
  createResolveSession,
  requireDatabase,
  requireSession,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { playerService } from '../services/player.service.js';
import { validateUsernameParam } from '../utils/playerInput.js';
import { toUsernameAvailability } from '../utils/playerResponse.js';

export const USERNAME_AVAILABILITY_LIMIT_PER_MINUTE = 60;

/**
 * Username availability is advisory and available to any valid session,
 * anonymous or player-bound. It never reveals the owner of a username.
 */
export function createUsernameRouter({
  service = playerService,
  sessionResolver = createResolveSession(),
  databaseGuard = requireDatabase,
  sessionGuard = requireSession,
  rateLimiterFactory = createRateLimiter,
  availabilityLimit = USERNAME_AVAILABILITY_LIMIT_PER_MINUTE,
  windowMs = 60_000,
} = {}) {
  const router = Router();
  const availabilityLimiter = rateLimiterFactory({ limit: availabilityLimit, windowMs });

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get(
    '/:username/availability',
    availabilityLimiter,
    databaseGuard,
    sessionResolver,
    sessionGuard,
    async (req, res) => {
      const username = validateUsernameParam(req.params.username);
      const { available } = await service.checkUsernameAvailability(username);

      res.status(200).json({
        data: toUsernameAvailability(username, available),
        meta: { requestId: res.locals.requestId },
      });
    },
  );

  return router;
}
