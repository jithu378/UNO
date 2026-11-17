import { getConnectionState } from '../config/db.js';
import { logger } from '../config/logger.js';
import { sessionService } from '../services/session.service.js';
import { readSessionCookie, setSessionCookie } from '../utils/cookies.js';
import { AppError } from './errors.js';

function defaultIsConnected() {
  return getConnectionState().connected;
}

/**
 * Fails fast when the database is unavailable. Session routes must never treat
 * an outage as an anonymous request.
 */
export function createRequireDatabase({ isConnected = defaultIsConnected } = {}) {
  return function requireDatabase(_req, _res, next) {
    if (!isConnected()) {
      next(new AppError(503, 'DATABASE_UNAVAILABLE', 'The database is temporarily unavailable.'));
      return;
    }
    next();
  };
}

export const requireDatabase = createRequireDatabase();

/**
 * Resolves the session cookie (when present) and attaches `req.auth`:
 * `{ session, sessionId, playerObjectId }`. Identity comes exclusively from the
 * validated session document — never from request input.
 *
 * Renews the cookie on success without changing the token or writing to
 * MongoDB, and streams a throttled `lastUsedAt` update on the side.
 */
export function createResolveSession({ service = sessionService } = {}) {
  return async function resolveSession(req, res, next) {
    req.auth = null;

    try {
      const token = readSessionCookie(req);
      if (!token) {
        next();
        return;
      }

      const session = await service.resolveSession(token);
      if (!session) {
        next();
        return;
      }

      req.auth = {
        session,
        sessionId: session._id ?? null,
        playerObjectId: session.playerObjectId ?? null,
      };

      setSessionCookie(res, token);

      if (typeof service.touchSession === 'function') {
        Promise.resolve(service.touchSession(session)).catch((error) => {
          logger.warn('Unable to update session lastUsedAt.', {
            message: error?.message ?? 'unknown error',
          });
        });
      }

      next();
    } catch (error) {
      // Never convert a database failure into an unauthenticated request.
      next(error);
    }
  };
}

export const resolveSession = createResolveSession();

export function requireSession(req, _res, next) {
  if (!req.auth) {
    next(new AppError(401, 'SESSION_REQUIRED', 'A valid session is required.'));
    return;
  }
  next();
}

export function requirePlayer(req, _res, next) {
  if (!req.auth) {
    next(new AppError(401, 'SESSION_REQUIRED', 'A valid session is required.'));
    return;
  }
  if (!req.auth.playerObjectId) {
    next(new AppError(403, 'ACCOUNT_REQUIRED', 'No player account is linked to this session.'));
    return;
  }
  next();
}
