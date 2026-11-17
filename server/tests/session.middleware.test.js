import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRequireDatabase,
  createResolveSession,
  requirePlayer,
  requireSession,
} from '../src/middleware/auth.js';
import { AppError } from '../src/middleware/errors.js';
import { generateSessionToken } from '../src/utils/sessionToken.js';

function createFakeResponse() {
  const cookies = [];
  return {
    cookies,
    cookie(name, value, options) {
      cookies.push({ name, value, options });
    },
  };
}

function run(middleware, req, res = createFakeResponse()) {
  return new Promise((resolve) => {
    middleware(req, res, (error) => resolve({ error, req, res }));
  });
}

test('requireDatabase fails with 503 when the connection is not ready', async () => {
  const middleware = createRequireDatabase({ isConnected: () => false });
  const { error } = await run(middleware, {});

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 503);
  assert.equal(error.code, 'DATABASE_UNAVAILABLE');
});

test('requireDatabase passes when the connection is ready', async () => {
  const middleware = createRequireDatabase({ isConnected: () => true });
  const { error } = await run(middleware, {});

  assert.equal(error, undefined);
});

test('resolveSession leaves anonymous requests unauthenticated without a query', async () => {
  let resolveCalls = 0;
  const service = {
    async resolveSession() {
      resolveCalls += 1;
      return null;
    },
  };
  const middleware = createResolveSession({ service });

  const { error, req, res } = await run(middleware, { headers: {} });

  assert.equal(error, undefined);
  assert.equal(req.auth, null);
  assert.equal(resolveCalls, 0);
  assert.equal(res.cookies.length, 0);
});

test('resolveSession attaches identity from the session and renews the cookie', async () => {
  const token = generateSessionToken();
  const session = { _id: 'session-1', playerObjectId: 'player-1', lastUsedAt: new Date() };
  const touched = [];
  const service = {
    async resolveSession(received) {
      assert.equal(received, token);
      return session;
    },
    async touchSession(received) {
      touched.push(received);
      return false;
    },
  };
  const middleware = createResolveSession({ service });

  const { error, req, res } = await run(middleware, {
    headers: { cookie: `theme=dark; umo_session=${token}` },
  });

  assert.equal(error, undefined);
  assert.equal(req.auth.session, session);
  assert.equal(req.auth.sessionId, 'session-1');
  assert.equal(req.auth.playerObjectId, 'player-1');
  assert.equal(res.cookies.length, 1);
  assert.equal(res.cookies[0].name, 'umo_session');
  assert.equal(res.cookies[0].value, token);
  assert.equal(touched.length, 1);
});

test('resolveSession never hides database failures as unauthenticated requests', async () => {
  const failure = new Error('database exploded');
  const service = {
    async resolveSession() {
      throw failure;
    },
  };
  const middleware = createResolveSession({ service });

  const { error, req } = await run(middleware, {
    headers: { cookie: `umo_session=${generateSessionToken()}` },
  });

  assert.equal(error, failure);
  assert.equal(req.auth, null);
});

test('requireSession rejects missing authentication', async () => {
  const { error } = await run(requireSession, { auth: null });

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, 'SESSION_REQUIRED');
});

test('requireSession accepts any resolved session', async () => {
  const { error } = await run(requireSession, { auth: { playerObjectId: null } });
  assert.equal(error, undefined);
});

test('requirePlayer rejects anonymous sessions with 403', async () => {
  const { error } = await run(requirePlayer, { auth: { playerObjectId: null } });

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, 'ACCOUNT_REQUIRED');
});

test('requirePlayer rejects missing sessions with 401 and accepts linked players', async () => {
  const missing = await run(requirePlayer, { auth: null });
  assert.equal(missing.error.statusCode, 401);
  assert.equal(missing.error.code, 'SESSION_REQUIRED');

  const linked = await run(requirePlayer, { auth: { playerObjectId: 'player-1' } });
  assert.equal(linked.error, undefined);
});
