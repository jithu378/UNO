import mongoose from 'mongoose';
import { AppError } from '../middleware/errors.js';
import {
  PLAYER_UNIQUE_FIELDS,
  Player,
  isDuplicateKeyError,
} from '../models/player.model.js';
import { sessionService as defaultSessionService } from './session.service.js';

/** The second and later explicit username changes require 30 rolling days. */
export const USERNAME_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

/** ...and 10 additional completed matches since the previous change. */
export const USERNAME_CHANGE_MATCH_REQUIREMENT = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

function sessionInvalidError() {
  return new AppError(
    401,
    'SESSION_INVALID',
    'The session is no longer linked to a player account.',
  );
}

function sessionRequiredError() {
  return new AppError(401, 'SESSION_REQUIRED', 'A valid session is required.');
}

function usernameTakenError() {
  return new AppError(409, 'USERNAME_TAKEN', 'That username is already taken.');
}

function usernameEligibilityError(details) {
  return new AppError(
    403,
    'USERNAME_CHANGE_NOT_ELIGIBLE',
    'This account is not yet eligible to change its username.',
    details,
  );
}

/**
 * Runs account creation and session binding in one MongoDB transaction.
 *
 * Transactions require a replica set (Atlas qualifies). There is deliberately
 * no non-transactional fallback: a partial account/binding state is worse than
 * a hard failure.
 */
async function defaultRunInTransaction(work) {
  const dbSession = await mongoose.startSession();

  try {
    let result;
    await dbSession.withTransaction(async () => {
      result = await work(dbSession);
    });
    return result;
  } finally {
    await dbSession.endSession();
  }
}

/**
 * Player account business logic. All dependencies are injectable so the test
 * suite runs without a live database.
 */
export function createPlayerService({
  PlayerModel = Player,
  sessions = defaultSessionService,
  runInTransaction = defaultRunInTransaction,
  now = () => new Date(),
} = {}) {
  /**
   * Creates a player from the anonymous session and binds that session to it.
   * A client-supplied player ID is impossible: the model factory generates it
   * and the route only passes the allowlisted fields.
   */
  async function createAccount({ session, sessionToken, displayName, avatarId, username, dob }) {
    if (!sessionToken) {
      throw new AppError(401, 'SESSION_REQUIRED', 'A valid session is required.');
    }
    if (session?.playerObjectId) {
      throw new AppError(
        409,
        'ACCOUNT_ALREADY_EXISTS',
        'This session is already linked to a player account.',
      );
    }

    try {
      return await runInTransaction(async (dbSession) => {
        const accountFields = { displayName, avatarId, username };
        if (dob !== undefined) accountFields.dob = dob;

        const player = PlayerModel.createAccount(accountFields);
        await player.save({ session: dbSession });

        const bound = await sessions.bindSessionToPlayer(sessionToken, player._id, { dbSession });
        if (!bound) {
          // The session expired, was revoked, or was bound concurrently. The
          // surrounding transaction rolls the player creation back.
          throw new AppError(
            409,
            'SESSION_NOT_BINDABLE',
            'This session can no longer be linked to a new account.',
          );
        }

        return player;
      });
    } catch (error) {
      if (isDuplicateKeyError(error, PLAYER_UNIQUE_FIELDS.USERNAME)) {
        throw usernameTakenError();
      }
      throw error;
    }
  }

  /**
   * Loads the player referenced by the authenticated session, including DOB.
   * Every other query leaves the sensitive field unselected.
   */
  async function getPlayer(playerObjectId) {
    const player = await PlayerModel.findById(playerObjectId, '+dob');
    if (!player) throw sessionInvalidError();
    return player;
  }

  /** Updates only the two allowlisted profile fields. */
  async function updateProfile(playerObjectId, updates) {
    const player = await PlayerModel.findOneAndUpdate(
      { _id: playerObjectId },
      { $set: updates },
      { new: true, runValidators: true, context: 'query' },
    );

    if (!player) throw sessionInvalidError();
    return player;
  }

  /**
   * Registers the initial username. The conditional filter guarantees a player
   * can only transition from "no username" to "username" once.
   */
  async function registerUsername(playerObjectId, username) {
    try {
      const player = await PlayerModel.findOneAndUpdate(
        {
          _id: playerObjectId,
          $or: [{ username: null }, { username: { $exists: false } }],
        },
        { $set: { username } },
        { new: true, runValidators: true, context: 'query' },
      );

      if (player) return player;
    } catch (error) {
      if (isDuplicateKeyError(error, PLAYER_UNIQUE_FIELDS.USERNAME)) {
        throw usernameTakenError();
      }
      throw error;
    }

    const existing = await PlayerModel.findById(playerObjectId);
    if (!existing) throw sessionInvalidError();

    throw new AppError(409, 'USERNAME_ALREADY_SET', 'This account already has a username.');
  }

  /**
   * Explicit username change.
   *
   * The first change (count 0) is free. Later changes need both 30 rolling days
   * and 10 additional completed matches. Eligibility is evaluated from the
   * server-owned document, then enforced again in the update filter, so two
   * concurrent requests cannot both consume the same observation.
   */
  async function changeUsername(playerObjectId, username) {
    const player = await PlayerModel.findById(playerObjectId);
    if (!player) throw sessionInvalidError();

    if (!player.username) {
      throw new AppError(
        409,
        'USERNAME_NOT_SET',
        'Register a username before changing it.',
      );
    }
    if (player.username === username) {
      throw new AppError(409, 'USERNAME_UNCHANGED', 'Choose a different username.');
    }

    const current = now();
    const changeCount = Number.isInteger(player.usernameChangeCount)
      ? player.usernameChangeCount
      : 0;
    const matchesCompleted = Number.isInteger(player.matchesCompleted)
      ? player.matchesCompleted
      : 0;
    const matchesAtChange = Number.isInteger(player.matchesAtChange)
      ? player.matchesAtChange
      : 0;

    const filter = {
      _id: playerObjectId,
      username: player.username,
      usernameChangeCount: changeCount,
    };

    if (changeCount >= 1) {
      const changedAt = player.usernameChangedAt ? new Date(player.usernameChangedAt) : null;
      const changedAtTime = changedAt && !Number.isNaN(changedAt.getTime())
        ? changedAt.getTime()
        : null;
      const eligibleAtTime = changedAtTime === null
        ? null
        : changedAtTime + USERNAME_CHANGE_COOLDOWN_MS;

      if (eligibleAtTime === null || current.getTime() < eligibleAtTime) {
        throw usernameEligibilityError({
          reason: 'cooldown',
          eligibleAt: eligibleAtTime === null ? null : new Date(eligibleAtTime).toISOString(),
          daysRemaining: eligibleAtTime === null
            ? null
            : Math.max(1, Math.ceil((eligibleAtTime - current.getTime()) / DAY_MS)),
        });
      }

      const matchesSinceChange = matchesCompleted - matchesAtChange;
      if (matchesSinceChange < USERNAME_CHANGE_MATCH_REQUIREMENT) {
        throw usernameEligibilityError({
          reason: 'matches',
          matchesSinceChange,
          matchesRemaining: USERNAME_CHANGE_MATCH_REQUIREMENT - matchesSinceChange,
        });
      }

      filter.usernameChangedAt = {
        $lte: new Date(current.getTime() - USERNAME_CHANGE_COOLDOWN_MS),
      };
      filter.matchesAtChange = matchesAtChange;
      filter.matchesCompleted = {
        $gte: matchesAtChange + USERNAME_CHANGE_MATCH_REQUIREMENT,
      };
    }

    try {
      const updated = await PlayerModel.findOneAndUpdate(
        filter,
        [
          {
            $set: {
              username,
              usernameChangedAt: current,
              // Snapshot the server-owned count at update time.
              matchesAtChange: '$matchesCompleted',
              usernameChangeCount: { $add: ['$usernameChangeCount', 1] },
            },
          },
        ],
        // Mongoose 9 requires `updatePipeline` before it accepts an array
        // update; without it every explicit change threw before reaching MongoDB.
        { returnDocument: 'after', updatePipeline: true },
      );

      if (updated) return updated;
    } catch (error) {
      if (isDuplicateKeyError(error, PLAYER_UNIQUE_FIELDS.USERNAME)) {
        throw usernameTakenError();
      }
      throw error;
    }

    throw new AppError(
      409,
      'USERNAME_CHANGE_CONFLICT',
      'The account changed while processing the request. Please retry.',
    );
  }

  /**
   * Permanently deletes an authenticated player.
   *
   * The player's sessions and the player document are removed in one MongoDB
   * transaction. There is deliberately no non-transactional fallback: a
   * partially deleted account would be worse than a hard failure. The player is
   * identified only by the authenticated session's `_id`; no client-supplied
   * identifier is accepted.
   *
   * A player document that is already missing is not an error. Its sessions are
   * still revoked, and the operation remains safe to repeat after a retry.
   */
  async function deleteAccount(playerObjectId) {
    if (!playerObjectId) throw sessionRequiredError();

    return runInTransaction(async (dbSession) => {
      const sessionsRevoked = await sessions.revokeAllSessions(playerObjectId, { dbSession });

      const result = await PlayerModel.deleteOne(
        { _id: playerObjectId },
        { session: dbSession },
      );

      return {
        deleted: (result?.deletedCount ?? 0) > 0,
        sessionsRevoked,
      };
    });
  }

  /** Advisory availability check; the unique index remains authoritative. */
  async function checkUsernameAvailability(username) {
    const existing = await PlayerModel.exists({ username });
    return { username, available: !existing };
  }

  return {
    createAccount,
    getPlayer,
    updateProfile,
    registerUsername,
    changeUsername,
    deleteAccount,
    checkUsernameAvailability,
  };
}

export const playerService = createPlayerService();
