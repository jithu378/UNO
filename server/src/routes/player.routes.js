import { Router } from 'express';
import {
  createResolveSession,
  requireDatabase,
  requirePlayer,
  requireSession,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { playerService } from '../services/player.service.js';
import { readSessionCookie } from '../utils/cookies.js';
import {
  validateCreateAccountBody,
  validateProfileUpdateBody,
  validateUsernameBody,
} from '../utils/playerInput.js';
import { toAccountPlayer, toPublicPlayer } from '../utils/playerResponse.js';

/** Account creation is deliberately expensive to abuse. */
export const PLAYER_CREATE_LIMIT_PER_HOUR = 5;

/** Explicit username writes are limited independently of reads. */
export const USERNAME_WRITE_LIMIT_PER_HOUR = 10;

const HOUR_MS = 60 * 60 * 1000;

/**
 * Player account routes.
 *
 * Identity always comes from `req.auth`, which is populated exclusively from
 * the validated session. No handler reads a player ID from params, query, or
 * body for authentication.
 */
export function createPlayerRouter({
  service = playerService,
  sessionResolver = createResolveSession(),
  databaseGuard = requireDatabase,
  playerGuard = requirePlayer,
  sessionGuard = requireSession,
  rateLimiterFactory = createRateLimiter,
  createLimit = PLAYER_CREATE_LIMIT_PER_HOUR,
  usernameLimit = USERNAME_WRITE_LIMIT_PER_HOUR,
  windowMs = HOUR_MS,
} = {}) {
  const router = Router();

  const createLimiter = rateLimiterFactory({ limit: createLimit, windowMs });
  const usernameLimiter = rateLimiterFactory({ limit: usernameLimit, windowMs });

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  async function createAccountHandler(req, res) {
    const input = validateCreateAccountBody(req.body);
    const player = await service.createAccount({
      session: req.auth.session,
      sessionToken: readSessionCookie(req),
      ...input,
    });

    res.status(201).json({
      data: toPublicPlayer(player),
      meta: { requestId: res.locals.requestId },
    });
  }

  async function getMeHandler(req, res) {
    const player = await service.getPlayer(req.auth.playerObjectId);

    // The account owner is the only recipient allowed to see date of birth.
    res.status(200).json({
      data: toAccountPlayer(player),
      meta: { requestId: res.locals.requestId },
    });
  }

  async function updateProfileHandler(req, res) {
    const updates = validateProfileUpdateBody(req.body);
    const player = await service.updateProfile(req.auth.playerObjectId, updates);

    res.status(200).json({
      data: toPublicPlayer(player),
      meta: { requestId: res.locals.requestId },
    });
  }

  async function registerUsernameHandler(req, res) {
    const username = validateUsernameBody(req.body);
    const player = await service.registerUsername(req.auth.playerObjectId, username);

    res.status(200).json({
      data: toPublicPlayer(player),
      meta: { requestId: res.locals.requestId },
    });
  }

  async function changeUsernameHandler(req, res) {
    const username = validateUsernameBody(req.body);
    const player = await service.changeUsername(req.auth.playerObjectId, username);

    res.status(200).json({
      data: toPublicPlayer(player),
      meta: { requestId: res.locals.requestId },
    });
  }

  router.post('/', createLimiter, databaseGuard, sessionResolver, sessionGuard, createAccountHandler);
  router.get('/me', databaseGuard, sessionResolver, playerGuard, getMeHandler);
  router.patch('/me', databaseGuard, sessionResolver, playerGuard, updateProfileHandler);
  router.post(
    '/me/username',
    usernameLimiter,
    databaseGuard,
    sessionResolver,
    playerGuard,
    registerUsernameHandler,
  );
  router.put(
    '/me/username',
    usernameLimiter,
    databaseGuard,
    sessionResolver,
    playerGuard,
    changeUsernameHandler,
  );

  return router;
}
