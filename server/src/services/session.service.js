import { Session } from '../models/session.model.js';
import { generateSessionToken, hashSessionToken, isValidSessionToken } from '../utils/sessionToken.js';

/** Anonymous sessions are cleaned up after seven days if never bound. */
export const ANONYMOUS_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** `lastUsedAt` is written at most once per day per session. */
export const LAST_USED_TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

function toTime(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

/**
 * Creates the session service. `SessionModel` and `now` are injectable so the
 * normal test suite can run without a live MongoDB connection.
 */
export function createSessionService({ SessionModel = Session, now = () => new Date() } = {}) {
  /**
   * Creates an anonymous session, or reuses the session identified by
   * `existingToken` when it is still valid. A supplied token never chooses the
   * token for a newly created session.
   */
  async function createSession({ existingToken } = {}) {
    if (isValidSessionToken(existingToken)) {
      const existing = await resolveSession(existingToken);
      if (existing) {
        return { session: existing, token: existingToken, created: false };
      }
    }

    const current = now();
    const token = generateSessionToken();
    const session = await SessionModel.create({
      tokenHash: hashSessionToken(token),
      playerObjectId: null,
      createdAt: current,
      lastUsedAt: current,
      expiresAt: new Date(current.getTime() + ANONYMOUS_SESSION_TTL_MS),
    });

    return { session, token, created: true };
  }

  /**
   * Resolves a raw token to a session. Malformed tokens return null without a
   * database query. Expired sessions are treated as missing and are left for
   * the TTL index to remove. Database errors propagate to the caller.
   */
  async function resolveSession(rawToken) {
    if (!isValidSessionToken(rawToken)) return null;

    const session = await SessionModel.findOne({ tokenHash: hashSessionToken(rawToken) });
    if (!session) return null;

    const expiresAt = toTime(session.expiresAt);
    if (expiresAt !== null && expiresAt <= now().getTime()) return null;

    return session;
  }

  /** Revokes one session. Only the session document is deleted. */
  async function revokeSession(rawToken) {
    if (!isValidSessionToken(rawToken)) return false;

    const result = await SessionModel.deleteOne({ tokenHash: hashSessionToken(rawToken) });
    return (result?.deletedCount ?? 0) > 0;
  }

  /**
   * Revokes every session linked to a player. Player records and statistics are
   * never touched.
   *
   * Pass `dbSession` to run the deletion inside a transaction, so account
   * deletion can revoke every session and remove the player atomically.
   */
  async function revokeAllSessions(playerObjectId, { dbSession } = {}) {
    if (!playerObjectId) return 0;

    const result = await SessionModel.deleteMany(
      { playerObjectId },
      dbSession ? { session: dbSession } : undefined,
    );
    return result?.deletedCount ?? 0;
  }

  /**
   * Atomically binds an anonymous session to a player exactly once, clearing
   * the anonymous expiration. Pass `dbSession` to run inside a transaction.
   */
  async function bindSessionToPlayer(rawToken, playerObjectId, { dbSession } = {}) {
    if (!isValidSessionToken(rawToken) || !playerObjectId) return null;

    const current = now();
    return SessionModel.findOneAndUpdate(
      {
        tokenHash: hashSessionToken(rawToken),
        playerObjectId: null,
        $or: [{ expiresAt: null }, { expiresAt: { $gt: current } }],
      },
      {
        $set: { playerObjectId },
        $unset: { expiresAt: '' },
      },
      {
        new: true,
        ...(dbSession ? { session: dbSession } : {}),
      },
    );
  }

  /**
   * Throttled `lastUsedAt` update: at most one write per session per day, and
   * only when the timestamp is actually stale.
   */
  async function touchSession(session) {
    if (!session?._id) return false;

    const current = now();
    const lastUsedAt = toTime(session.lastUsedAt);
    if (lastUsedAt !== null && current.getTime() - lastUsedAt < LAST_USED_TOUCH_INTERVAL_MS) {
      return false;
    }

    const cutoff = new Date(current.getTime() - LAST_USED_TOUCH_INTERVAL_MS);
    const result = await SessionModel.updateOne(
      { _id: session._id, lastUsedAt: { $lt: cutoff } },
      { $set: { lastUsedAt: current } },
    );
    return (result?.modifiedCount ?? 0) > 0;
  }

  return {
    createSession,
    resolveSession,
    revokeSession,
    revokeAllSessions,
    bindSessionToPlayer,
    touchSession,
  };
}

export const sessionService = createSessionService();
