import { Router } from 'express';
import { createResolveSession, requireDatabase, requirePlayer } from '../middleware/auth.js';
import { createRateLimiter, DEFAULT_RATE_LIMIT_WINDOW_MS } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/errors.js';
import { sessionService } from '../services/session.service.js';
import { clearSessionCookie, readSessionCookie, setSessionCookie } from '../utils/cookies.js';

/** Fixed-window limits for the session endpoints. */
export const SESSION_CREATE_LIMIT_PER_MINUTE = 10;
export const SESSION_LOGOUT_LIMIT_PER_MINUTE = 30;

function toIsoString(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Allowlisted session representation. The raw token and `tokenHash` are never
 * part of an API response.
 */
export function toSessionResponse(session) {
  const hasAccount = Boolean(session?.playerObjectId);
  return {
    hasAccount,
    createdAt: toIsoString(session?.createdAt),
    expiresAt: toIsoString(session?.expiresAt),
  };
}

/**
 * Session routes.
 *
 * Every dependency is injectable so the test suite can run without MongoDB and
 * without sharing rate-limit state between tests.
 */
export function createSessionRouter({
  service = sessionService,
  sessionResolver = createResolveSession({ service }),
  databaseGuard = requireDatabase,
  playerGuard = requirePlayer,
  rateLimiterFactory = createRateLimiter,
  createLimit = SESSION_CREATE_LIMIT_PER_MINUTE,
  logoutLimit = SESSION_LOGOUT_LIMIT_PER_MINUTE,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
} = {}) {
  const router = Router();

  const createLimiter = rateLimiterFactory({ limit: createLimit, windowMs });
  const logoutLimiter = rateLimiterFactory({ limit: logoutLimit, windowMs });

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  /**
   * Creates an anonymous session, or reuses the current one. The raw token is
   * only ever written to the HttpOnly cookie.
   */
  async function createSessionHandler(req, res) {
    if (req.auth) {
      res.status(200).json({
        data: toSessionResponse(req.auth.session),
        meta: { requestId: res.locals.requestId },
      });
      return;
    }

    const result = await service.createSession({ existingToken: readSessionCookie(req) });
    if (!result?.token || !result.session) {
      throw new AppError(500, 'SESSION_CREATION_FAILED', 'The session could not be created.');
    }

    setSessionCookie(res, result.token);

    res.status(result.created ? 201 : 200).json({
      data: toSessionResponse(result.session),
      meta: { requestId: res.locals.requestId },
    });
  }

  /**
   * Revokes the current session. Idempotent: a missing or unknown cookie still
   * returns 204 so the client can always recover. Only the session document is
   * deleted — never the player account or statistics.
   */
  async function logoutCurrentHandler(req, res) {
    const token = readSessionCookie(req);

    // A database failure propagates to the error handler (500/503) and leaves
    // the cookie intact rather than silently logging the player out.
    if (token) await service.revokeSession(token);

    clearSessionCookie(res);
    res.status(204).end();
  }

  /** Revokes every session of the authenticated player, including this device. */
  async function logoutAllHandler(req, res) {
    await service.revokeAllSessions(req.auth.playerObjectId);

    clearSessionCookie(res);
    res.status(204).end();
  }

  router.post('/', createLimiter, databaseGuard, sessionResolver, createSessionHandler);

  // Logout by raw token is safe: the digest is the key, so only the holder of
  // the cookie can revoke it. No pre-resolve read is needed, and no cookie is
  // renewed just before it is cleared.
  router.delete('/current', logoutLimiter, databaseGuard, logoutCurrentHandler);
  router.delete('/', logoutLimiter, databaseGuard, sessionResolver, playerGuard, logoutAllHandler);

  return router;
}
