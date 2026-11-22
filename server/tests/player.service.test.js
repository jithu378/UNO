import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_AVATAR_IDS } from '../src/models/player.model.js';
import {
  createPlayerService,
  USERNAME_CHANGE_COOLDOWN_MS,
  USERNAME_CHANGE_MATCH_REQUIREMENT,
} from '../src/services/player.service.js';

const AVATAR_ID = PLAYER_AVATAR_IDS[0];
const NOW = new Date('2026-06-01T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function createFakeSessions({
  bindResult = { _id: 'session-1' },
  bindError,
  revokeAllResult = 3,
  revokeAllError,
} = {}) {
  const calls = { bind: [], revokeAll: [] };
  return {
    calls,
    async bindSessionToPlayer(token, playerId, options) {
      calls.bind.push({ token, playerId, options });
      if (bindError) throw bindError;
      return bindResult;
    },
    async revokeAllSessions(playerObjectId, options) {
      calls.revokeAll.push({ playerObjectId, options });
      if (revokeAllError) throw revokeAllError;
      return revokeAllResult;
    },
  };
}

function createFakePlayerModel(overrides = {}) {
  const calls = {
    createAccount: [],
    save: [],
    findById: [],
    findByIdProjection: [],
    findOneAndUpdate: [],
    exists: [],
    deleteOne: [],
  };

  const model = {
    calls,
    findByIdResult: null,
    findOneAndUpdateResult: null,
    findOneAndUpdateError: null,
    existsResult: null,
    deleteOneResult: { deletedCount: 1 },
    deleteOneError: null,

    createAccount(fields) {
      calls.createAccount.push(fields);
      const player = {
        _id: 'player-object-id',
        playerId: `UMO-${'A'.repeat(32)}`,
        ...fields,
        createdAt: NOW,
        usernameChangeCount: 0,
        usernameChangedAt: null,
        matchesCompleted: 0,
        matchesAtChange: 0,
      };
      player.save = async (options) => {
        calls.save.push({ player, options });
        if (overrides.saveError) throw overrides.saveError;
      };
      return player;
    },

    async findById(id, projection) {
      calls.findById.push(id);
      calls.findByIdProjection.push(projection);
      return model.findByIdResult;
    },

    async findOneAndUpdate(filter, update, options) {
      calls.findOneAndUpdate.push({ filter, update, options });
      if (model.findOneAndUpdateError) throw model.findOneAndUpdateError;
      return model.findOneAndUpdateResult;
    },

    async exists(filter) {
      calls.exists.push(filter);
      return model.existsResult;
    },

    async deleteOne(filter, options) {
      calls.deleteOne.push({ filter, options });
      if (model.deleteOneError) throw model.deleteOneError;
      return model.deleteOneResult;
    },
  };

  return model;
}

function createHarness({ model: modelOverrides, sessions: sessionOverrides } = {}) {
  const model = createFakePlayerModel(modelOverrides);
  const sessions = createFakeSessions(sessionOverrides);
  let committed = false;
  let transactionCount = 0;

  const runInTransaction = async (work) => {
    transactionCount += 1;
    const dbSession = { id: `tx-${transactionCount}` };
    const result = await work(dbSession);
    committed = true;
    return result;
  };

  const service = createPlayerService({
    PlayerModel: model,
    sessions,
    runInTransaction,
    now: () => NOW,
  });

  return {
    service,
    model,
    sessions,
    get committed() {
      return committed;
    },
    get transactionCount() {
      return transactionCount;
    },
  };
}

function fakePlayer(overrides = {}) {
  return {
    _id: 'player-1',
    playerId: `UMO-${'B'.repeat(32)}`,
    username: 'old_name',
    displayName: 'Alice',
    avatarId: AVATAR_ID,
    createdAt: NOW,
    usernameChangeCount: 0,
    usernameChangedAt: null,
    matchesCompleted: 0,
    matchesAtChange: 0,
    ...overrides,
  };
}

function bindFailure(code) {
  return (error) => {
    const expectedStatus = ['SESSION_REQUIRED', 'SESSION_INVALID'].includes(code) ? 401 : 409;
    assert.equal(error.statusCode, expectedStatus);
    assert.equal(error.code, code);
    return true;
  };
}

test('createAccount creates a player and binds the same session inside one transaction', async () => {
  const harness = createHarness();
  const session = { _id: 'session-1', playerObjectId: null };

  const player = await harness.service.createAccount({
    session,
    sessionToken: 'raw-session-token',
    displayName: 'Alice',
    avatarId: AVATAR_ID,
    username: 'alice_01',
  });

  assert.equal(player._id, 'player-object-id');
  assert.equal(harness.transactionCount, 1);
  assert.equal(harness.committed, true);
  assert.deepEqual(harness.model.calls.createAccount[0], {
    displayName: 'Alice',
    avatarId: AVATAR_ID,
    username: 'alice_01',
  });

  const [{ options }] = harness.model.calls.save;
  const [{ token, playerId, options: bindOptions }] = harness.sessions.calls.bind;
  assert.equal(token, 'raw-session-token');
  assert.equal(playerId, 'player-object-id');
  assert.equal(bindOptions.dbSession, options.session);
});

test('createAccount supports accounts without a username', async () => {
  const harness = createHarness();

  await harness.service.createAccount({
    session: { playerObjectId: null },
    sessionToken: 'raw-session-token',
    displayName: 'Alice',
    avatarId: AVATAR_ID,
  });

  assert.equal(harness.model.calls.createAccount[0].username, undefined);
  // No DOB is fabricated for accounts that do not supply one.
  assert.equal(Object.hasOwn(harness.model.calls.createAccount[0], 'dob'), false);
});

test('createAccount passes a supplied date of birth to the player document', async () => {
  const harness = createHarness();

  await harness.service.createAccount({
    session: { playerObjectId: null },
    sessionToken: 'raw-session-token',
    displayName: 'Alice',
    avatarId: AVATAR_ID,
    dob: '1998-02-28',
  });

  assert.equal(harness.model.calls.createAccount[0].dob, '1998-02-28');
});

test('createAccount rejects an already player-bound session before opening a transaction', async () => {
  const harness = createHarness();

  await assert.rejects(
    () => harness.service.createAccount({
      session: { _id: 'session-1', playerObjectId: 'player-1' },
      sessionToken: 'raw-session-token',
      displayName: 'Alice',
      avatarId: AVATAR_ID,
    }),
    bindFailure('ACCOUNT_ALREADY_EXISTS'),
  );

  assert.equal(harness.transactionCount, 0);
  assert.equal(harness.model.calls.createAccount.length, 0);
});

test('createAccount requires the session token to bind', async () => {
  const harness = createHarness();

  await assert.rejects(
    () => harness.service.createAccount({
      session: { playerObjectId: null },
      displayName: 'Alice',
      avatarId: AVATAR_ID,
    }),
    bindFailure('SESSION_REQUIRED'),
  );
});

test('createAccount rolls back when player creation fails', async () => {
  const harness = createHarness({ model: { saveError: new Error('save failed') } });

  await assert.rejects(
    () => harness.service.createAccount({
      session: { playerObjectId: null },
      sessionToken: 'raw-session-token',
      displayName: 'Alice',
      avatarId: AVATAR_ID,
    }),
    /save failed/,
  );

  assert.equal(harness.committed, false);
  assert.equal(harness.sessions.calls.bind.length, 0);
});

test('createAccount rolls back when session binding fails', async () => {
  const harness = createHarness({ sessions: { bindResult: null } });

  await assert.rejects(
    () => harness.service.createAccount({
      session: { playerObjectId: null },
      sessionToken: 'raw-session-token',
      displayName: 'Alice',
      avatarId: AVATAR_ID,
    }),
    bindFailure('SESSION_NOT_BINDABLE'),
  );

  assert.equal(harness.committed, false);
  assert.equal(harness.sessions.calls.bind.length, 1);
});

test('createAccount rolls back when the session service throws', async () => {
  const harness = createHarness({ sessions: { bindError: new Error('binding exploded') } });

  await assert.rejects(
    () => harness.service.createAccount({
      session: { playerObjectId: null },
      sessionToken: 'raw-session-token',
      displayName: 'Alice',
      avatarId: AVATAR_ID,
    }),
    /binding exploded/,
  );

  assert.equal(harness.committed, false);
});

test('createAccount maps a duplicate username to 409 USERNAME_TAKEN', async () => {
  const harness = createHarness({
    model: {
      saveError: { code: 11000, keyPattern: { username: 1 }, keyValue: { username: 'taken' } },
    },
  });

  await assert.rejects(
    () => harness.service.createAccount({
      session: { playerObjectId: null },
      sessionToken: 'raw-session-token',
      displayName: 'Alice',
      avatarId: AVATAR_ID,
      username: 'taken',
    }),
    bindFailure('USERNAME_TAKEN'),
  );
});

test('getPlayer returns the session-linked player or a session error', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();

  assert.equal(await harness.service.getPlayer('player-1'), harness.model.findByIdResult);
  // Only the authenticated account lookup explicitly includes the sensitive field.
  assert.deepEqual(harness.model.calls.findByIdProjection, ['+dob']);

  harness.model.findByIdResult = null;
  await assert.rejects(
    () => harness.service.getPlayer('missing'),
    bindFailure('SESSION_INVALID'),
  );
});

test('updateProfile writes only the allowlisted update object', async () => {
  const harness = createHarness();
  const updated = fakePlayer({ displayName: 'New Name' });
  harness.model.findOneAndUpdateResult = updated;

  const result = await harness.service.updateProfile('player-1', { displayName: 'New Name' });

  assert.equal(result, updated);
  const [{ filter, update, options }] = harness.model.calls.findOneAndUpdate;
  assert.deepEqual(filter, { _id: 'player-1' });
  assert.deepEqual(update, { $set: { displayName: 'New Name' } });
  assert.equal(options.new, true);
  assert.equal(options.runValidators, true);
  assert.equal(options.context, 'query');
});

test('updateProfile reports a missing player as an invalid session', async () => {
  const harness = createHarness();

  await assert.rejects(
    () => harness.service.updateProfile('missing', { displayName: 'New Name' }),
    bindFailure('SESSION_INVALID'),
  );
});

test('registerUsername conditionally sets the first username only', async () => {
  const harness = createHarness();
  const player = fakePlayer({ username: 'alice_01' });
  harness.model.findOneAndUpdateResult = player;

  assert.equal(await harness.service.registerUsername('player-1', 'alice_01'), player);

  const [{ filter, update, options }] = harness.model.calls.findOneAndUpdate;
  assert.equal(filter._id, 'player-1');
  assert.deepEqual(filter.$or, [{ username: null }, { username: { $exists: false } }]);
  assert.deepEqual(update, { $set: { username: 'alice_01' } });
  assert.equal(options.runValidators, true);
  assert.equal(Object.hasOwn(update.$set, 'usernameChangeCount'), false);
});

test('registerUsername rejects an account that already has a username', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer({ username: 'taken' });

  await assert.rejects(
    () => harness.service.registerUsername('player-1', 'new_name'),
    bindFailure('USERNAME_ALREADY_SET'),
  );

  assert.deepEqual(harness.model.calls.findById, ['player-1']);
});

test('registerUsername reports a missing player and maps duplicate usernames', async () => {
  const missing = createHarness();
  missing.model.findByIdResult = null;
  await assert.rejects(
    () => missing.service.registerUsername('missing', 'new_name'),
    bindFailure('SESSION_INVALID'),
  );

  const duplicate = createHarness();
  duplicate.model.findOneAndUpdateError = {
    code: 11000,
    keyPattern: { username: 1 },
    keyValue: { username: 'taken' },
  };
  await assert.rejects(
    () => duplicate.service.registerUsername('player-1', 'taken'),
    bindFailure('USERNAME_TAKEN'),
  );
});

test('the first explicit username change is free and increments the counter', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();
  const updated = fakePlayer({ username: 'new_name', usernameChangeCount: 1 });
  harness.model.findOneAndUpdateResult = updated;

  assert.equal(await harness.service.changeUsername('player-1', 'new_name'), updated);

  const [{ filter, update }] = harness.model.calls.findOneAndUpdate;
  assert.deepEqual(filter, {
    _id: 'player-1',
    username: 'old_name',
    usernameChangeCount: 0,
  });
  assert.deepEqual(update, [{
    $set: {
      username: 'new_name',
      usernameChangedAt: NOW,
      matchesAtChange: '$matchesCompleted',
      usernameChangeCount: { $add: ['$usernameChangeCount', 1] },
    },
  }]);
});

test('username changes pass the aggregation pipeline option to Mongoose', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();
  const updated = fakePlayer({ username: 'new_name', usernameChangeCount: 1 });
  harness.model.findOneAndUpdateResult = updated;

  assert.equal(await harness.service.changeUsername('player-1', 'new_name'), updated);

  const [{ update, options }] = harness.model.calls.findOneAndUpdate;
  // Mongoose 9 rejects array updates unless `updatePipeline` is set explicitly.
  assert.equal(options.updatePipeline, true);
  assert.equal(options.returnDocument, 'after');
  assert.equal(Object.hasOwn(options, 'new'), false);
  assert.ok(Array.isArray(update), 'expected an aggregation-pipeline update');
});

test('changing to the same username or before registration is rejected', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();
  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'old_name'),
    bindFailure('USERNAME_UNCHANGED'),
  );

  harness.model.findByIdResult = fakePlayer({ username: undefined });
  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'new_name'),
    bindFailure('USERNAME_NOT_SET'),
  );

  assert.equal(harness.model.calls.findOneAndUpdate.length, 0);
});

test('later changes require the full 30-day cooldown', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer({
    usernameChangeCount: 1,
    usernameChangedAt: new Date(NOW.getTime() - 10 * DAY_MS),
    matchesCompleted: 25,
    matchesAtChange: 0,
  });

  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'new_name'),
    (error) => {
      assert.equal(error.statusCode, 403);
      assert.equal(error.code, 'USERNAME_CHANGE_NOT_ELIGIBLE');
      assert.equal(error.details.reason, 'cooldown');
      assert.equal(error.details.daysRemaining, 20);
      return true;
    },
  );

  assert.equal(harness.model.calls.findOneAndUpdate.length, 0);
});

test('later changes require 10 additional completed matches', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer({
    usernameChangeCount: 1,
    usernameChangedAt: new Date(NOW.getTime() - 31 * DAY_MS),
    matchesCompleted: 5,
    matchesAtChange: 0,
  });

  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'new_name'),
    (error) => {
      assert.equal(error.code, 'USERNAME_CHANGE_NOT_ELIGIBLE');
      assert.equal(error.details.reason, 'matches');
      assert.equal(error.details.matchesRemaining, 5);
      return true;
    },
  );

  assert.equal(harness.model.calls.findOneAndUpdate.length, 0);
});

test('later changes succeed with both eligibility conditions and a conditional filter', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer({
    usernameChangeCount: 1,
    usernameChangedAt: new Date(NOW.getTime() - 30 * DAY_MS),
    matchesCompleted: 15,
    matchesAtChange: 5,
  });
  const updated = fakePlayer({ username: 'new_name', usernameChangeCount: 2 });
  harness.model.findOneAndUpdateResult = updated;

  assert.equal(await harness.service.changeUsername('player-1', 'new_name'), updated);

  const [{ filter, update }] = harness.model.calls.findOneAndUpdate;
  assert.deepEqual(filter, {
    _id: 'player-1',
    username: 'old_name',
    usernameChangeCount: 1,
    usernameChangedAt: { $lte: new Date(NOW.getTime() - USERNAME_CHANGE_COOLDOWN_MS) },
    matchesAtChange: 5,
    matchesCompleted: { $gte: 5 + USERNAME_CHANGE_MATCH_REQUIREMENT },
  });
  assert.deepEqual(update[0].$set.matchesAtChange, '$matchesCompleted');
});

test('a concurrent change that invalidates the observed state becomes a conflict', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();
  harness.model.findOneAndUpdateResult = null;

  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'new_name'),
    bindFailure('USERNAME_CHANGE_CONFLICT'),
  );
});

test('a duplicate username during a change becomes 409 USERNAME_TAKEN', async () => {
  const harness = createHarness();
  harness.model.findByIdResult = fakePlayer();
  harness.model.findOneAndUpdateError = {
    code: 11000,
    keyPattern: { username: 1 },
    keyValue: { username: 'taken' },
  };

  await assert.rejects(
    () => harness.service.changeUsername('player-1', 'taken'),
    bindFailure('USERNAME_TAKEN'),
  );
});

test('username availability is advisory and never reveals ownership', async () => {
  const harness = createHarness();

  harness.model.existsResult = null;
  assert.deepEqual(
    await harness.service.checkUsernameAvailability('free_name'),
    { username: 'free_name', available: true },
  );

  harness.model.existsResult = { _id: 'player-1' };
  assert.deepEqual(
    await harness.service.checkUsernameAvailability('taken_name'),
    { username: 'taken_name', available: false },
  );

  assert.deepEqual(harness.model.calls.exists, [
    { username: 'free_name' },
    { username: 'taken_name' },
  ]);
});

test('deleteAccount revokes sessions and deletes the player in one transaction', async () => {
  const harness = createHarness();

  const result = await harness.service.deleteAccount('player-1');

  assert.deepEqual(result, { deleted: true, sessionsRevoked: 3 });
  assert.equal(harness.transactionCount, 1);
  assert.equal(harness.committed, true);

  const [{ playerObjectId, options: sessionOptions }] = harness.sessions.calls.revokeAll;
  assert.equal(playerObjectId, 'player-1');
  assert.ok(sessionOptions.dbSession);

  const [{ filter, options: playerOptions }] = harness.model.calls.deleteOne;
  assert.deepEqual(filter, { _id: 'player-1' });
  assert.equal(playerOptions.session, sessionOptions.dbSession);
});

test('deleteAccount rejects a missing player identity before opening a transaction', async () => {
  const harness = createHarness();

  for (const value of [null, undefined, '']) {
    await assert.rejects(
      () => harness.service.deleteAccount(value),
      (error) => {
        assert.equal(error.statusCode, 401);
        assert.equal(error.code, 'SESSION_REQUIRED');
        return true;
      },
    );
  }

  assert.equal(harness.transactionCount, 0);
  assert.equal(harness.sessions.calls.revokeAll.length, 0);
  assert.equal(harness.model.calls.deleteOne.length, 0);
});

test('deleteAccount rolls back when session revocation fails', async () => {
  const harness = createHarness({
    sessions: { revokeAllError: new Error('session revocation failed') },
  });

  await assert.rejects(
    () => harness.service.deleteAccount('player-1'),
    /session revocation failed/,
  );

  assert.equal(harness.committed, false);
  assert.equal(harness.sessions.calls.revokeAll.length, 1);
  assert.equal(harness.model.calls.deleteOne.length, 0);
});

test('deleteAccount rolls back when player deletion fails', async () => {
  const harness = createHarness();
  harness.model.deleteOneError = new Error('player deletion failed');

  await assert.rejects(
    () => harness.service.deleteAccount('player-1'),
    /player deletion failed/,
  );

  assert.equal(harness.committed, false);
  assert.equal(harness.sessions.calls.revokeAll.length, 1);
  assert.equal(harness.model.calls.deleteOne.length, 1);
});

test('deleteAccount treats an already-missing player document as success', async () => {
  const harness = createHarness();
  harness.model.deleteOneResult = { deletedCount: 0 };

  const result = await harness.service.deleteAccount('player-1');

  assert.deepEqual(result, { deleted: false, sessionsRevoked: 3 });
  assert.equal(harness.committed, true);
  assert.equal(harness.sessions.calls.revokeAll.length, 1);
});

test('deleteAccount remains safe when a transaction callback is retried', async () => {
  const model = createFakePlayerModel();
  const sessions = createFakeSessions();
  let transactionCount = 0;

  const service = createPlayerService({
    PlayerModel: model,
    sessions,
    now: () => NOW,
    runInTransaction: async (work) => {
      transactionCount += 1;
      const dbSession = { id: 'tx-retry' };
      await work(dbSession);
      return work(dbSession);
    },
  });

  const result = await service.deleteAccount('player-1');

  assert.deepEqual(result, { deleted: true, sessionsRevoked: 3 });
  assert.equal(transactionCount, 1);
  assert.equal(sessions.calls.revokeAll.length, 2);
  assert.equal(model.calls.deleteOne.length, 2);
  assert.deepEqual(model.calls.deleteOne.map(call => call.filter), [
    { _id: 'player-1' },
    { _id: 'player-1' },
  ]);
});
