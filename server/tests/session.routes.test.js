import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import { createSessionRouter, toSessionResponse } from '../src/routes/session.routes.js';
import { createRequireDatabase, createResolveSession } from '../src/middleware/auth.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { notFoundHandler, errorHandler } from '../src/middleware/errors.js';
import { requestContext } from '../src/middleware/requestContext.js';
import { generateSessionToken, hashSessionToken } from '../src/utils/sessionToken.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const ANONYMOUS_EXPIRY = new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000);

const passThrough = () => (_req, _res, next) => next();

function createHarness(overrides = {}) {
  const token = generateSessionToken();
  const anonymousSession = {
    _id: 'session-1',
    playerObjectId: null,
    createdAt: NOW,
    lastUsedAt: NOW,
    expiresAt: ANONYMOUS_EXPIRY,
  };

  const calls = { create: [], resolve: [], revoke: [], revokeAll: [] };
  const service = {
    async createSession(args) {
      calls.create.push(args);
      return overrides.createResult ?? { session: anonymousSession, token, created: true };
    },
    async resolveSession(received) {
      calls.resolve.push(received);
      if (overrides.resolveError) throw overrides.resolveError;
      return overrides.resolveResult ?? null;
    },
    async revokeSession(received) {
      calls.revoke.push(received);
      return true;
    },
    async revokeAllSessions(playerObjectId) {
      calls.revokeAll.push(playerObjectId);
      return 1;
    },
  };

  return { service, calls, token, anonymousSession };
}

function buildRouter(service, overrides = {}) {
  return createSessionRouter({
    service,
    sessionResolver: createResolveSession({ service }),
    databaseGuard: overrides.databaseGuard ?? ((_req, _res, next) => next()),
    rateLimiterFactory: overrides.rateLimiterFactory ?? passThrough,
  });
}

function buildApp(router) {
  const app = express();
  app.use(requestContext);
  app.use(express.json());
  app.use('/api/v1/sessions', router);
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

async function withServer(router, run) {
  const server = await startServer(buildApp(router));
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

test('toSessionResponse exposes only the allowlisted fields', () => {
  const response = toSessionResponse({
    tokenHash: 'secret-hash',
    playerObjectId: 'player-1',
    createdAt: NOW,
    expiresAt: null,
  });

  assert.deepEqual(response, {
    hasAccount: true,
    createdAt: NOW.toISOString(),
    expiresAt: null,
  });
  assert.equal(JSON.stringify(response).includes('secret-hash'), false);
});

test('POST /sessions creates an anonymous session and sets a persistent HttpOnly cookie', async () => {
  const harness = createHarness();

  await withServer(buildRouter(harness.service), async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/sessions`, { method: 'POST' });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const body = await response.json();
    assert.deepEqual(body.data, {
      hasAccount: false,
      createdAt: NOW.toISOString(),
      expiresAt: ANONYMOUS_EXPIRY.toISOString(),
    });
    assert.deepEqual(body.meta.requestId.length > 0, true);
    assert.equal(JSON.stringify(body).includes(harness.token), false);

    const cookie = getSetCookie(response);
    assert.match(cookie, /umo_session=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//i);
    assert.match(cookie, /Max-Age=34560000/i);
    assert.doesNotMatch(cookie, /Domain=/i);
    assert.doesNotMatch(cookie, /Secure/i);

    assert.deepEqual(harness.calls.create, [{ existingToken: null }]);
  });
});

test('POST /sessions reuses an existing session without creating another', async () => {
  const playerSession = {
    _id: 'session-2',
    playerObjectId: 'player-1',
    createdAt: NOW,
    lastUsedAt: NOW,
    expiresAt: null,
  };
  const harness = createHarness({ resolveResult: playerSession });

  await withServer(buildRouter(harness.service), async (server) => {
    const token = generateSessionToken();
    const response = await fetch(`${baseUrl(server)}/api/v1/sessions`, {
      method: 'POST',
      headers: { cookie: `umo_session=${token}` },
    });

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.hasAccount, true);
    assert.equal(body.data.expiresAt, null);
    assert.equal(JSON.stringify(body).includes(token), false);

    assert.deepEqual(harness.calls.resolve, [token]);
    assert.equal(harness.calls.create.length, 0);
    assert.match(getSetCookie(response), new RegExp(`umo_session=${token}`));
  });
});

test('DELETE /sessions/current is idempotent and clears the cookie', async () => {
  const harness = createHarness();
  const token = generateSessionToken();

  await withServer(buildRouter(harness.service), async (server) => {
    const withCookie = await fetch(`${baseUrl(server)}/api/v1/sessions/current`, {
      method: 'DELETE',
      headers: { cookie: `umo_session=${token}` },
    });

    assert.equal(withCookie.status, 204);
    assert.deepEqual(harness.calls.revoke, [token]);
    const cookie = getSetCookie(withCookie);
    assert.match(cookie, /umo_session=;/);
    assert.match(cookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    assert.match(cookie, /Path=\//i);

    const withoutCookie = await fetch(`${baseUrl(server)}/api/v1/sessions/current`, {
      method: 'DELETE',
    });

    assert.equal(withoutCookie.status, 204);
    assert.equal(harness.calls.revoke.length, 1);
    assert.match(getSetCookie(withoutCookie), /umo_session=;/);
  });
});

test('DELETE /sessions revokes every session for the authenticated player', async () => {
  const playerSession = {
    _id: 'session-2',
    playerObjectId: 'player-1',
    createdAt: NOW,
    lastUsedAt: NOW,
    expiresAt: null,
  };
  const harness = createHarness({ resolveResult: playerSession });

  await withServer(buildRouter(harness.service), async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/sessions`, {
      method: 'DELETE',
      headers: { cookie: `umo_session=${generateSessionToken()}` },
    });

    assert.equal(response.status, 204);
    assert.deepEqual(harness.calls.revokeAll, ['player-1']);
    assert.match(getSetCookie(response), /umo_session=;/);
  });
});

test('DELETE /sessions rejects anonymous sessions and missing sessions', async () => {
  const anonymous = {
    _id: 'session-1',
    playerObjectId: null,
    createdAt: NOW,
    lastUsedAt: NOW,
    expiresAt: ANONYMOUS_EXPIRY,
  };
  const harness = createHarness({ resolveResult: anonymous });

  await withServer(buildRouter(harness.service), async (server) => {
    const anonymousResponse = await fetch(`${baseUrl(server)}/api/v1/sessions`, {
      method: 'DELETE',
      headers: { cookie: `umo_session=${generateSessionToken()}` },
    });
    assert.equal(anonymousResponse.status, 403);
    assert.equal((await anonymousResponse.json()).error.code, 'ACCOUNT_REQUIRED');
    assert.equal(harness.calls.revokeAll.length, 0);

    const missingHarness = createHarness();
    const missingRouter = buildRouter(missingHarness.service);
    const missingServer = await startServer(buildApp(missingRouter));
    try {
      const missing = await fetch(`${baseUrl(missingServer)}/api/v1/sessions`, { method: 'DELETE' });
      assert.equal(missing.status, 401);
      assert.equal((await missing.json()).error.code, 'SESSION_REQUIRED');
    } finally {
      await closeServer(missingServer);
    }
  });
});

test('session routes return 503 when the database is unavailable', async () => {
  const harness = createHarness();
  const router = buildRouter(harness.service, {
    databaseGuard: createRequireDatabase({ isConnected: () => false }),
  });

  await withServer(router, async (server) => {
    const create = await fetch(`${baseUrl(server)}/api/v1/sessions`, { method: 'POST' });
    assert.equal(create.status, 503);
    assert.equal((await create.json()).error.code, 'DATABASE_UNAVAILABLE');

    const logout = await fetch(`${baseUrl(server)}/api/v1/sessions/current`, { method: 'DELETE' });
    assert.equal(logout.status, 503);
    assert.equal((await logout.json()).error.code, 'DATABASE_UNAVAILABLE');
  });
});

test('database failures during resolution are not reported as unauthenticated', async () => {
  const harness = createHarness({ resolveError: new Error('database down') });
  const router = buildRouter(harness.service);

  await withServer(router, async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/sessions`, {
      method: 'POST',
      headers: { cookie: `umo_session=${generateSessionToken()}` },
    });

    const body = await response.json();
    assert.notEqual(response.status, 401);
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    assert.equal(JSON.stringify(body).includes('umo_session'), false);
  });
});

test('session creation is rate limited per IP with Retry-After', async () => {
  const harness = createHarness();

  await withServer(buildRouter(harness.service, { rateLimiterFactory: createRateLimiter }), async (server) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await fetch(`${baseUrl(server)}/api/v1/sessions`, { method: 'POST' });
      assert.equal(response.status, 201);
    }

    const limited = await fetch(`${baseUrl(server)}/api/v1/sessions`, { method: 'POST' });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  });
});

test('session routes do not expose state-changing GET endpoints', async () => {
  const harness = createHarness();

  await withServer(buildRouter(harness.service), async (server) => {
    const response = await fetch(`${baseUrl(server)}/api/v1/sessions`);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.code, 'ROUTE_NOT_FOUND');
  });
});

test('session tokens, cookie values, and hashes never reach the logs', async () => {
  const harness = createHarness();
  const captured = [];
  const originals = { log: console.log, warn: console.warn, error: console.error };
  const capture = (...args) => captured.push(args.map(String).join(' '));

  console.log = capture;
  console.warn = capture;
  console.error = capture;

  try {
    await withServer(buildRouter(harness.service), async (server) => {
      const created = await fetch(`${baseUrl(server)}/api/v1/sessions`, { method: 'POST' });
      const token = getSetCookie(created).match(/umo_session=([^;]+)/)?.[1];
      assert.ok(token);

      await fetch(`${baseUrl(server)}/api/v1/sessions`, {
        method: 'POST',
        headers: { cookie: `umo_session=${token}` },
      });
      await fetch(`${baseUrl(server)}/api/v1/sessions/current`, {
        method: 'DELETE',
        headers: { cookie: `umo_session=${token}` },
      });
    });
  } finally {
    console.log = originals.log;
    console.warn = originals.warn;
    console.error = originals.error;
  }

  const output = captured.join('\n');
  const token = harness.token;
  assert.ok(output.length > 0);
  assert.equal(output.includes(token), false);
  assert.equal(output.includes(hashSessionToken(token)), false);
  assert.equal(output.toLowerCase().includes('umo_session='), false);
});

