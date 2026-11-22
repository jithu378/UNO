import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import {
  ACCOUNT_DELETE_LIMIT_PER_HOUR,
  createPlayerRouter,
} from '../src/routes/player.routes.js';
import { createUsernameRouter } from '../src/routes/username.routes.js';
import { createPlayerService } from '../src/services/player.service.js';
import { createApp } from '../src/app.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { AppError, errorHandler, notFoundHandler } from '../src/middleware/errors.js';
import { requestContext } from '../src/middleware/requestContext.js';
import { PLAYER_AVATAR_IDS } from '../src/models/player.model.js';

const AVATAR_ID = PLAYER_AVATAR_IDS[0];
const DOB = '1998-02-28';
const NOW = new Date('2026-06-01T12:00:00.000Z');

const ANONYMOUS_AUTH = {
  session: { _id: 'session-1', playerObjectId: null },
  sessionId: 'session-1',
  playerObjectId: null,
};

const PLAYER_AUTH = {
  session: { _id: 'session-1', playerObjectId: 'player-1' },
  sessionId: 'session-1',
  playerObjectId: 'player-1',
};

const passThrough = () => (_req, _res, next) => next();

function fakePlayer(overrides = {}) {
  return {
    _id: 'mongo-object-id',
    playerId: `UMO-${'A'.repeat(32)}`,
    username: 'alice_01',
    displayName: 'Alice',
    avatarId: AVATAR_ID,
    dob: '1998-02-28',
    createdAt: NOW,
    usernameChangeCount: 3,
    usernameChangedAt: NOW,
    matchesCompleted: 42,
    matchesAtChange: 12,
    ...overrides,
  };
}

function createFakeService(overrides = {}) {
  const calls = {
    createAccount: [],
    getPlayer: [],
    updateProfile: [],
    registerUsername: [],
    changeUsername: [],
    deleteAccount: [],
    checkUsernameAvailability: [],
  };

  const service = {
    async createAccount(args) {
      calls.createAccount.push(args);
      if (overrides.createError) throw overrides.createError;
      return overrides.createResult ?? fakePlayer({ username: null });
    },
    async getPlayer(playerObjectId) {
      calls.getPlayer.push(playerObjectId);
      if (overrides.getError) throw overrides.getError;
      return overrides.getResult ?? fakePlayer();
    },
    async updateProfile(playerObjectId, updates) {
      calls.updateProfile.push({ playerObjectId, updates });
      if (overrides.updateError) throw overrides.updateError;
      return overrides.updateResult ?? fakePlayer(updates);
    },
    async registerUsername(playerObjectId, username) {
      calls.registerUsername.push({ playerObjectId, username });
      if (overrides.registerError) throw overrides.registerError;
      return overrides.registerResult ?? fakePlayer({ username });
    },
    async changeUsername(playerObjectId, username) {
      calls.changeUsername.push({ playerObjectId, username });
      if (overrides.changeError) throw overrides.changeError;
      return overrides.changeResult ?? fakePlayer({ username });
    },
    async deleteAccount(playerObjectId) {
      calls.deleteAccount.push(playerObjectId);
      if (overrides.deleteError) throw overrides.deleteError;
      return overrides.deleteResult ?? { deleted: true, sessionsRevoked: 1 };
    },
    async checkUsernameAvailability(username) {
      calls.checkUsernameAvailability.push(username);
      if (overrides.availabilityError) throw overrides.availabilityError;
      return overrides.availabilityResult ?? { username, available: true };
    },
  };

  return { service, calls };
}

function buildApp({
  service,
  auth = null,
  rateLimiterFactory = passThrough,
  createLimit,
  usernameLimit,
  deleteLimit,
  availabilityLimit,
} = {}) {
  const sessionResolver = (req, _res, next) => {
    req.auth = typeof auth === 'function' ? auth(req) : auth;
    next();
  };

  const app = express();
  app.use(requestContext);
  app.use(express.json());
  app.use('/api/v1/players', createPlayerRouter({
    service,
    sessionResolver,
    databaseGuard: (_req, _res, next) => next(),
    rateLimiterFactory,
    createLimit,
    usernameLimit,
    deleteLimit,
  }));
  app.use('/api/v1/usernames', createUsernameRouter({
    service,
    sessionResolver,
    databaseGuard: (_req, _res, next) => next(),
    rateLimiterFactory,
    availabilityLimit,
  }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

function startServer(app) {
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

async function closeServer(server) {
  server.close();
  await once(server, 'close');
}

async function withServer(config, run) {
  const server = await startServer(buildApp(config));
  try {
    await run(server);
  } finally {
    await closeServer(server);
  }
}

function baseUrl(server) {
  return `http://127.0.0.1:${server.address().port}`;
}

function getSetCookie(response) {
  if (typeof response.headers.getSetCookie === 'function') {
    return response.headers.getSetCookie().join('\n');
  }
  return response.headers.get('set-cookie') ?? '';
}

test('POST /api/v1/players creates an account from the anonymous session', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'umo_session=raw-session-token',
      },
      body: JSON.stringify({
        displayName: '  Alice  ',
        avatarId: AVATAR_ID,
        username: '  Alice_01 ',
        dob: '1998-02-28',
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const body = await response.json();
    assert.deepEqual(Object.keys(body.data).sort(), [
      'avatarId',
      'createdAt',
      'displayName',
      'playerId',
      'username',
    ]);
    assert.equal(body.data.username, null);
    assert.equal(body.data.createdAt, NOW.toISOString());
    assert.equal(typeof body.meta.requestId, 'string');
    assert.equal(JSON.stringify(body).includes('mongo-object-id'), false);
    assert.equal(JSON.stringify(body).includes('usernameChangeCount'), false);
    assert.equal(JSON.stringify(body).includes('matchesCompleted'), false);
    // Registration responses are public player payloads and never carry DOB.
    assert.equal(JSON.stringify(body).includes('"dob"'), false);

    assert.equal(calls.createAccount.length, 1);
    const [created] = calls.createAccount;
    assert.equal(created.session, ANONYMOUS_AUTH.session);
    assert.equal(created.sessionToken, 'raw-session-token');
    assert.equal(created.displayName, 'Alice');
    assert.equal(created.avatarId, AVATAR_ID);
    assert.equal(created.username, 'alice_01');
  });
});

test('POST /api/v1/players accepts an account without a username', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alice',
        avatarId: AVATAR_ID,
        dob: '1998-02-28',
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(calls.createAccount[0].username, undefined);
  });
});

test('POST /api/v1/players rejects missing or null DOB', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    for (const body of [
      { displayName: 'Alice', avatarId: AVATAR_ID },
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: null },
    ]) {
      const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

      assert.equal(response.status, 400);
      const payload = await response.json();
      assert.equal(payload.error.code, 'VALIDATION_ERROR');
      assert.ok(payload.error.details.fields.dob);
    }

    assert.equal(calls.createAccount.length, 0);
  });
});

test('POST /api/v1/players accepts DOB and forwards only validated account fields', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Alice',
        avatarId: AVATAR_ID,
        username: 'alice_01',
        dob: '1998-02-28',
      }),
    });

    assert.equal(response.status, 201);
    assert.equal(calls.createAccount[0].dob, '1998-02-28');

    const body = await response.json();
    assert.equal(Object.hasOwn(body.data, 'dob'), false);
  });
});

test('POST /api/v1/players requires a valid session', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: null }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
    });

    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'SESSION_REQUIRED');
    assert.equal(calls.createAccount.length, 0);
  });
});

test('POST /api/v1/players rejects a player-bound session', async () => {
  const { service } = createFakeService({
    createError: new AppError(
      409,
      'ACCOUNT_ALREADY_EXISTS',
      'This session is already linked to a player account.',
    ),
  });

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
    });

    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'ACCOUNT_ALREADY_EXISTS');
  });
});

test('account creation rejects restricted fields and invalid payloads', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    const cases = [
      [{ avatarId: AVATAR_ID, dob: DOB }, 'displayName'],
      [{ displayName: 'A', avatarId: AVATAR_ID, dob: DOB }, 'displayName'],
      [{ displayName: 'Alice', avatarId: 'not-approved.png', dob: DOB }, 'avatarId'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB, playerId: `UMO-${'B'.repeat(32)}` }, 'playerId'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB, matchesCompleted: 999 }, 'matchesCompleted'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB, usernameChangeCount: 0 }, 'usernameChangeCount'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: '2999-01-01' }, 'dob'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: '2026-02-30' }, 'dob'],
      [{ displayName: 'Alice', avatarId: AVATAR_ID, dob: 'yesterday' }, 'dob'],
    ];

    for (const [body, field] of cases) {
      const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

      assert.equal(response.status, 400, `expected 400 for ${field}`);
      const payload = await response.json();
      assert.equal(payload.error.code, 'VALIDATION_ERROR');
      assert.ok(payload.error.details.fields[field], `expected field error for ${field}`);
    }

    assert.equal(calls.createAccount.length, 0);
  });
});

test('GET /api/v1/players/me returns only the session-linked player', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`);

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.playerId, fakePlayer().playerId);
    assert.equal(body.data.username, 'alice_01');
    assert.equal(body.data.displayName, 'Alice');
    assert.equal(body.data.dob, '1998-02-28');
    assert.equal(JSON.stringify(body).includes('mongo-object-id'), false);
    assert.deepEqual(calls.getPlayer, ['player-1']);
  });
});

test('GET /api/v1/players/me returns null DOB for a legacy account', async () => {
  const { service } = createFakeService({
    getResult: fakePlayer({ dob: undefined }),
  });

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`);

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(Object.hasOwn(body.data, 'dob'), true);
    assert.equal(body.data.dob, null);
  });
});

test('GET /api/v1/players/me requires a player session', async () => {
  await withServer({ service: createFakeService().service, auth: null }, async (server) => {
    const missing = await fetch(`${baseUrl(server)}/api/v1/players/me`);
    assert.equal(missing.status, 401);
    assert.equal((await missing.json()).error.code, 'SESSION_REQUIRED');
  });

  await withServer({ service: createFakeService().service, auth: ANONYMOUS_AUTH }, async (server) => {
    const anonymous = await fetch(`${baseUrl(server)}/api/v1/players/me`);
    assert.equal(anonymous.status, 403);
    assert.equal((await anonymous.json()).error.code, 'ACCOUNT_REQUIRED');
  });
});

test('PATCH /api/v1/players/me applies only allowlisted profile fields', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: '  New   Name ', avatarId: AVATAR_ID }),
    });

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.displayName, 'New Name');
    // Profile updates remain public payloads and must not echo DOB.
    assert.equal(Object.hasOwn(body.data, 'dob'), false);
    assert.deepEqual(calls.updateProfile, [{
      playerObjectId: 'player-1',
      updates: { displayName: 'New Name', avatarId: AVATAR_ID },
    }]);
  });
});

test('PATCH /api/v1/players/me rejects restricted fields and empty updates', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    for (const field of ['playerId', 'username', 'dob', 'matchesCompleted', 'usernameChangeCount', 'createdAt']) {
      const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: 'Alice', [field]: 'server-owned' }),
      });

      assert.equal(response.status, 400, `expected 400 for ${field}`);
      const payload = await response.json();
      assert.equal(payload.error.code, 'VALIDATION_ERROR');
      assert.ok(payload.error.details.fields[field]);
    }

    const empty = await fetch(`${baseUrl(server)}/api/v1/players/me`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(empty.status, 400);

    assert.equal(calls.updateProfile.length, 0);
  });
});

test('DELETE /api/v1/players/me deletes only the authenticated player and clears the cookie', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, {
      method: 'DELETE',
      headers: {
        'content-type': 'application/json',
        cookie: 'umo_session=raw-session-token',
      },
      // A client-supplied identifier must never choose the account.
      body: JSON.stringify({ playerId: `UMO-${'B'.repeat(32)}`, _id: 'other-player' }),
    });

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(calls.deleteAccount, ['player-1']);

    const cookie = getSetCookie(response);
    assert.match(cookie, /umo_session=;/);
    assert.match(cookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    assert.match(cookie, /Path=\//i);
  });
});

test('DELETE /api/v1/players/me requires a player session', async () => {
  const missing = createFakeService();
  await withServer({ service: missing.service, auth: null }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, { method: 'DELETE' });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'SESSION_REQUIRED');
    assert.equal(missing.calls.deleteAccount.length, 0);
  });

  const anonymous = createFakeService();
  await withServer({ service: anonymous.service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, { method: 'DELETE' });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'ACCOUNT_REQUIRED');
    assert.equal(anonymous.calls.deleteAccount.length, 0);
  });
});

test('DELETE /api/v1/players/me never clears the cookie when deletion fails', async () => {
  const { service, calls } = createFakeService({
    deleteError: new AppError(500, 'INTERNAL_ERROR', 'The account could not be deleted.'),
  });

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, { method: 'DELETE' });

    assert.equal(response.status, 500);
    assert.equal((await response.json()).error.code, 'INTERNAL_ERROR');
    assert.equal(calls.deleteAccount.length, 1);
    assert.doesNotMatch(getSetCookie(response), /Expires=Thu, 01 Jan 1970/);
  });
});

test('account deletion defaults to five attempts per hour', () => {
  assert.equal(ACCOUNT_DELETE_LIMIT_PER_HOUR, 5);
});

test('account deletion is rate limited per IP', async () => {
  const { service } = createFakeService();

  await withServer({
    service,
    auth: PLAYER_AUTH,
    rateLimiterFactory: createRateLimiter,
    deleteLimit: 2,
  }, async (server) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`${baseUrl(server)}/api/v1/players/me`, { method: 'DELETE' });
      assert.equal(response.status, 204);
    }

    const limited = await fetch(`${baseUrl(server)}/api/v1/players/me`, { method: 'DELETE' });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  });
});

test('POST /api/v1/players/me/username registers an initial username', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: '  New_Name ' }),
    });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.username, 'new_name');
    assert.deepEqual(calls.registerUsername, [{
      playerObjectId: 'player-1',
      username: 'new_name',
    }]);
  });
});

test('username registration requires a player session and valid input', async () => {
  await withServer({ service: createFakeService().service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'new_name' }),
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'ACCOUNT_REQUIRED');
  });

  const { service, calls } = createFakeService();
  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const invalid = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'bad-name' }),
    });
    assert.equal(invalid.status, 400);
    assert.ok((await invalid.json()).error.details.fields.username);

    const unknown = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'new_name', extra: true }),
    });
    assert.equal(unknown.status, 400);

    assert.equal(calls.registerUsername.length, 0);
  });
});

test('PUT /api/v1/players/me/username changes a username and surfaces policy errors', async () => {
  const { service, calls } = createFakeService();

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'new_name' }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(calls.changeUsername, [{
      playerObjectId: 'player-1',
      username: 'new_name',
    }]);
  });

  const ineligible = createFakeService({
    changeError: new AppError(
      403,
      'USERNAME_CHANGE_NOT_ELIGIBLE',
      'This account is not yet eligible to change its username.',
      { reason: 'cooldown', daysRemaining: 12 },
    ),
  });
  await withServer({ service: ineligible.service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players/me/username`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'new_name' }),
    });

    assert.equal(response.status, 403);
    const body = await response.json();
    assert.equal(body.error.code, 'USERNAME_CHANGE_NOT_ELIGIBLE');
    assert.equal(body.error.details.reason, 'cooldown');
  });
});

test('username availability works for anonymous and player sessions without revealing ownership', async () => {
  const anonymous = createFakeService({
    availabilityResult: { username: 'alice_01', available: false },
  });

  await withServer({ service: anonymous.service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/usernames/Alice_01/availability`);

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.data, { username: 'alice_01', available: false });
    assert.deepEqual(Object.keys(body.data).sort(), ['available', 'username']);
    assert.deepEqual(anonymous.calls.checkUsernameAvailability, ['alice_01']);
  });

  const player = createFakeService();
  await withServer({ service: player.service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/usernames/free_name/availability`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { username: 'free_name', available: true });
  });
});

test('username availability requires a session and a valid username', async () => {
  await withServer({ service: createFakeService().service, auth: null }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/usernames/alice/availability`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'SESSION_REQUIRED');
  });

  const { service, calls } = createFakeService();
  await withServer({ service, auth: ANONYMOUS_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/usernames/bad-name/availability`);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(calls.checkUsernameAvailability.length, 0);
  });
});

test('account creation is rate limited per IP', async () => {
  const { service } = createFakeService();

  await withServer({
    service,
    auth: ANONYMOUS_AUTH,
    rateLimiterFactory: createRateLimiter,
    createLimit: 2,
  }, async (server) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
      });
      assert.equal(response.status, 201);
    }

    const limited = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
    });

    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  });
});

test('the real player service rejects a bound session without opening a transaction', async () => {
  const service = createPlayerService({
    PlayerModel: {
      createAccount() {
        throw new Error('should not create');
      },
    },
    sessions: { bindSessionToPlayer: async () => null },
    runInTransaction: async () => {
      throw new Error('should not open a transaction');
    },
  });

  await withServer({ service, auth: PLAYER_AUTH }, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/players`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'umo_session=raw-session-token',
      },
      body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
    });

    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'ACCOUNT_ALREADY_EXISTS');
  });
});

test('player and username routes are mounted under /api/v1', async () => {
  const app = createApp();
  const server = await startServer(app);
  const base = baseUrl(server);

  try {
    const player = await fetch(`${base}/api/v1/players/me`);
    assert.equal(player.status, 503);
    assert.equal((await player.json()).error.code, 'DATABASE_UNAVAILABLE');

    const availability = await fetch(`${base}/api/v1/usernames/alice/availability`);
    assert.equal(availability.status, 503);
    assert.equal((await availability.json()).error.code, 'DATABASE_UNAVAILABLE');

    // The deletion route is mounted and still fails closed when the database is down.
    const deletion = await fetch(`${base}/api/v1/players/me`, { method: 'DELETE' });
    assert.equal(deletion.status, 503);
    assert.equal((await deletion.json()).error.code, 'DATABASE_UNAVAILABLE');

    // Global CSRF still protects the new state-changing route.
    const crossSite = await fetch(`${base}/api/v1/players`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB }),
    });
    assert.equal(crossSite.status, 403);
    assert.equal((await crossSite.json()).error.code, 'ORIGIN_NOT_ALLOWED');

    const crossSiteDelete = await fetch(`${base}/api/v1/players/me`, {
      method: 'DELETE',
      headers: { origin: 'https://evil.example.com' },
    });
    assert.equal(crossSiteDelete.status, 403);
    assert.equal((await crossSiteDelete.json()).error.code, 'ORIGIN_NOT_ALLOWED');
  } finally {
    await closeServer(server);
  }
});
