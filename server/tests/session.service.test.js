import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANONYMOUS_SESSION_TTL_MS,
  createSessionService,
  LAST_USED_TOUCH_INTERVAL_MS,
} from '../src/services/session.service.js';
import { generateSessionToken, hashSessionToken, isValidSessionToken } from '../src/utils/sessionToken.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const now = () => NOW;

function createFakeModel(overrides = {}) {
  const calls = {
    create: [],
    findOne: [],
    deleteOne: [],
    deleteMany: [],
    deleteManyOptions: [],
    findOneAndUpdate: [],
    updateOne: [],
  };

  return {
    calls,
    async create(document) {
      calls.create.push(document);
      return { _id: 'session-1', ...document };
    },
    async findOne(filter) {
      calls.findOne.push(filter);
      return null;
    },
    async deleteOne(filter) {
      calls.deleteOne.push(filter);
      return { deletedCount: 0 };
    },
    async deleteMany(filter, options) {
      calls.deleteMany.push(filter);
      calls.deleteManyOptions.push(options);
      return { deletedCount: 0 };
    },
    async findOneAndUpdate(filter, update, options) {
      calls.findOneAndUpdate.push({ filter, update, options });
      return null;
    },
    async updateOne(filter, update) {
      calls.updateOne.push({ filter, update });
      return { modifiedCount: 0 };
    },
    ...overrides,
  };
}

test('createSession stores only the hash with a seven-day anonymous expiry', async () => {
  const model = createFakeModel();
  const service = createSessionService({ SessionModel: model, now });

  const result = await service.createSession();

  assert.equal(result.created, true);
  assert.equal(isValidSessionToken(result.token), true);
  assert.equal(model.calls.findOne.length, 0);
  assert.equal(model.calls.create.length, 1);

  const stored = model.calls.create[0];
  assert.equal(stored.tokenHash, hashSessionToken(result.token));
  assert.equal(stored.tokenHash === result.token, false);
  assert.equal(stored.playerObjectId, null);
  assert.equal(stored.expiresAt.getTime(), NOW.getTime() + ANONYMOUS_SESSION_TTL_MS);
});

test('createSession reuses a valid existing session without writing', async () => {
  const existingToken = generateSessionToken();
  const existing = { _id: 'existing', playerObjectId: 'player-1', expiresAt: null };
  const model = createFakeModel({ findOne: async () => existing });
  const service = createSessionService({ SessionModel: model, now });

  const result = await service.createSession({ existingToken });

  assert.equal(result.created, false);
  assert.equal(result.token, existingToken);
  assert.equal(result.session, existing);
  assert.equal(model.calls.create.length, 0);
});

test('createSession ignores malformed or unknown client tokens', async () => {
  const malformedModel = createFakeModel();
  const malformed = await createSessionService({ SessionModel: malformedModel, now })
    .createSession({ existingToken: 'not-a-token' });

  assert.equal(malformedModel.calls.findOne.length, 0);
  assert.notEqual(malformed.token, 'not-a-token');

  const unknownToken = generateSessionToken();
  const unknownModel = createFakeModel();
  const unknown = await createSessionService({ SessionModel: unknownModel, now })
    .createSession({ existingToken: unknownToken });

  assert.equal(unknownModel.calls.findOne.length, 1);
  assert.notEqual(unknown.token, unknownToken);
  assert.equal(unknown.created, true);
});

test('resolveSession rejects malformed tokens without querying the database', async () => {
  const model = createFakeModel();
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.resolveSession('malformed'), null);
  assert.equal(await service.resolveSession(undefined), null);
  assert.equal(model.calls.findOne.length, 0);
});

test('resolveSession hashes valid tokens for the indexed lookup', async () => {
  const token = generateSessionToken();
  const session = { _id: 'session-1', playerObjectId: null, expiresAt: null };
  const model = createFakeModel({ findOne: async (filter) => {
    model.calls.findOne.push(filter);
    return session;
  } });
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.resolveSession(token), session);
  assert.deepEqual(model.calls.findOne[0], { tokenHash: hashSessionToken(token) });
});

test('resolveSession treats expired anonymous sessions as missing', async () => {
  const token = generateSessionToken();
  const expired = {
    _id: 'session-1',
    expiresAt: new Date(NOW.getTime() - 1),
  };
  const model = createFakeModel({ findOne: async () => expired });
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.resolveSession(token), null);
});

test('resolveSession keeps player sessions alive and honours future expiries', async () => {
  const token = generateSessionToken();

  const playerSession = { _id: 'player-session', playerObjectId: 'player-1', expiresAt: null };
  const playerModel = createFakeModel({ findOne: async () => playerSession });
  assert.equal(
    await createSessionService({ SessionModel: playerModel, now }).resolveSession(token),
    playerSession,
  );

  const futureSession = {
    _id: 'future-session',
    expiresAt: new Date(NOW.getTime() + 60_000),
  };
  const futureModel = createFakeModel({ findOne: async () => futureSession });
  assert.equal(
    await createSessionService({ SessionModel: futureModel, now }).resolveSession(token),
    futureSession,
  );
});

test('resolveSession propagates database failures instead of hiding them', async () => {
  const model = createFakeModel({ findOne: async () => { throw new Error('db down'); } });
  const service = createSessionService({ SessionModel: model, now });

  await assert.rejects(
    () => service.resolveSession(generateSessionToken()),
    /db down/,
  );
});

test('revokeSession deletes only the matching session document', async () => {
  const token = generateSessionToken();
  const model = createFakeModel({ deleteOne: async (filter) => {
    model.calls.deleteOne.push(filter);
    return { deletedCount: 1 };
  } });
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.revokeSession(token), true);
  assert.deepEqual(model.calls.deleteOne[0], { tokenHash: hashSessionToken(token) });

  assert.equal(await service.revokeSession('malformed'), false);
  assert.equal(model.calls.deleteOne.length, 1);
});

test('revokeAllSessions targets only sessions for the player', async () => {
  const model = createFakeModel({ deleteMany: async (filter, options) => {
    model.calls.deleteMany.push(filter);
    model.calls.deleteManyOptions.push(options);
    return { deletedCount: 3 };
  } });
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.revokeAllSessions('player-1'), 3);
  assert.deepEqual(model.calls.deleteMany[0], { playerObjectId: 'player-1' });
  // Logout-all keeps its existing non-transactional behavior.
  assert.equal(model.calls.deleteManyOptions[0], undefined);

  assert.equal(await service.revokeAllSessions(null), 0);
  assert.equal(model.calls.deleteMany.length, 1);
});

test('revokeAllSessions forwards a transaction session when provided', async () => {
  const model = createFakeModel({ deleteMany: async (filter, options) => {
    model.calls.deleteMany.push(filter);
    model.calls.deleteManyOptions.push(options);
    return { deletedCount: 2 };
  } });
  const service = createSessionService({ SessionModel: model, now });
  const dbSession = { id: 'transaction-1' };

  assert.equal(
    await service.revokeAllSessions('player-1', { dbSession }),
    2,
  );
  assert.deepEqual(model.calls.deleteMany[0], { playerObjectId: 'player-1' });
  assert.deepEqual(model.calls.deleteManyOptions[0], { session: dbSession });
});

test('bindSessionToPlayer binds an anonymous session once and clears its expiry', async () => {
  const token = generateSessionToken();
  const bound = { _id: 'session-1', playerObjectId: 'player-1', expiresAt: undefined };
  const model = createFakeModel({ findOneAndUpdate: async (filter, update, options) => {
    model.calls.findOneAndUpdate.push({ filter, update, options });
    return bound;
  } });
  const service = createSessionService({ SessionModel: model, now });

  const result = await service.bindSessionToPlayer(token, 'player-1');

  assert.equal(result, bound);
  const [{ filter, update, options }] = model.calls.findOneAndUpdate;
  assert.equal(filter.tokenHash, hashSessionToken(token));
  assert.equal(filter.playerObjectId, null);
  assert.deepEqual(filter.$or, [
    { expiresAt: null },
    { expiresAt: { $gt: NOW } },
  ]);
  assert.deepEqual(update, {
    $set: { playerObjectId: 'player-1' },
    $unset: { expiresAt: '' },
  });
  assert.equal(options.session, undefined);

  assert.equal(await service.bindSessionToPlayer('malformed', 'player-1'), null);
  assert.equal(model.calls.findOneAndUpdate.length, 1);
});

test('bindSessionToPlayer forwards a transaction session when provided', async () => {
  const token = generateSessionToken();
  const dbSession = { id: 'transaction-1' };
  const model = createFakeModel({ findOneAndUpdate: async (filter, update, options) => {
    model.calls.findOneAndUpdate.push({ filter, update, options });
    return { _id: 'session-1' };
  } });
  const service = createSessionService({ SessionModel: model, now });

  await service.bindSessionToPlayer(token, 'player-1', { dbSession });

  assert.equal(model.calls.findOneAndUpdate[0].options.session, dbSession);
});

test('touchSession writes at most once per day and only when stale', async () => {
  const model = createFakeModel();
  const service = createSessionService({ SessionModel: model, now });

  assert.equal(await service.touchSession(null), false);
  assert.equal(await service.touchSession({ _id: 'session-1', lastUsedAt: NOW }), false);
  assert.equal(model.calls.updateOne.length, 0);

  const stale = {
    _id: 'session-1',
    lastUsedAt: new Date(NOW.getTime() - LAST_USED_TOUCH_INTERVAL_MS - 1),
  };
  model.updateOne = async (filter, update) => {
    model.calls.updateOne.push({ filter, update });
    return { modifiedCount: 1 };
  };

  assert.equal(await service.touchSession(stale), true);
  const [{ filter, update }] = model.calls.updateOne;
  assert.equal(filter._id, 'session-1');
  assert.deepEqual(filter.lastUsedAt, {
    $lt: new Date(NOW.getTime() - LAST_USED_TOUCH_INTERVAL_MS),
  });
  assert.deepEqual(update, { $set: { lastUsedAt: NOW } });
});
