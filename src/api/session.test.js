import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TIMEOUT_MS } from './client.js';
import { ensureSession, isSessionExpiredError, SESSION_TIMEOUT_MS } from './session.js';

function createClientSpy(handler) {
  const calls = [];
  const client = {
    async post(...args) {
      calls.push(args);
      return handler(...args, calls.length - 1);
    },
  };
  return { client, calls };
}

function sessionResponse({
  hasAccount = false,
  createdAt = '2026-01-01T00:00:00.000Z',
  expiresAt = '2026-01-08T00:00:00.000Z',
  requestId = 'req-session',
} = {}) {
  return {
    data: { hasAccount, createdAt, expiresAt },
    meta: { requestId },
  };
}

test('bootstrap creates a new anonymous session', async () => {
  const { client, calls } = createClientSpy(() => sessionResponse());
  const session = await ensureSession({ client });

  assert.deepEqual(session, {
    hasAccount: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    expiresAt: '2026-01-08T00:00:00.000Z',
    requestId: 'req-session',
  });
  assert.equal(calls.length, 1);
});

test('bootstrap accepts a reused existing session', async () => {
  const { client } = createClientSpy(() => sessionResponse({
    createdAt: '2025-12-20T08:30:00.000Z',
    expiresAt: '2025-12-27T08:30:00.000Z',
    requestId: 'req-reused',
  }));

  const session = await ensureSession({ client });

  assert.equal(session.hasAccount, false);
  assert.equal(session.createdAt, '2025-12-20T08:30:00.000Z');
  assert.equal(session.expiresAt, '2025-12-27T08:30:00.000Z');
  assert.equal(session.requestId, 'req-reused');
});

test('bootstrap exposes an account-bound session from the backend response', async () => {
  const { client } = createClientSpy(() => sessionResponse({
    hasAccount: true,
    createdAt: '2025-11-01T12:00:00.000Z',
    expiresAt: null,
    requestId: 'req-account',
  }));

  const session = await ensureSession({ client });

  assert.equal(session.hasAccount, true);
  assert.equal(session.createdAt, '2025-11-01T12:00:00.000Z');
  assert.equal(session.expiresAt, null);
  assert.equal(session.requestId, 'req-account');
});

test('bootstrap rejects a malformed session response', async () => {
  const { client } = createClientSpy(() => ({
    data: { createdAt: null, expiresAt: null },
    meta: { requestId: 'req-invalid' },
  }));

  await assert.rejects(ensureSession({ client }), {
    name: 'ApiError',
    code: 'INVALID_RESPONSE',
  });
});

test('concurrent bootstrap calls share one in-flight request', async () => {
  let resolveRequest;
  const pending = new Promise(resolve => {
    resolveRequest = resolve;
  });
  const { client, calls } = createClientSpy(() => pending);

  const first = ensureSession({ client });
  const second = ensureSession({ client });

  assert.equal(first, second);
  assert.equal(calls.length, 1);

  resolveRequest(sessionResponse());
  const [firstResult, secondResult] = await Promise.all([first, second]);

  assert.deepEqual(firstResult, secondResult);
  assert.equal(calls.length, 1);
});

test('a failed bootstrap clears the in-flight promise', async () => {
  const cause = new Error('Session service unavailable.');
  const { client, calls } = createClientSpy(() => Promise.reject(cause));

  await assert.rejects(ensureSession({ client }), error => error === cause);

  assert.equal(calls.length, 1);
});

test('a subsequent bootstrap call retries after a failure', async () => {
  let attempt = 0;
  const cause = new Error('Session service unavailable.');
  const { client, calls } = createClientSpy(() => {
    attempt += 1;
    return attempt === 1 ? Promise.reject(cause) : sessionResponse({ requestId: 'req-retry' });
  });

  await assert.rejects(ensureSession({ client }), error => error === cause);

  const session = await ensureSession({ client });

  assert.equal(calls.length, 2);
  assert.equal(session.requestId, 'req-retry');
});

test('bootstrap uses POST /sessions through the same-origin API client', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(sessionResponse()), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };

  try {
    await ensureSession();

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/v1/sessions');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.credentials, 'include');
    assert.equal(calls[0].init.body, undefined);
    assert.ok(!Object.keys(calls[0].init.headers)
      .map(name => name.toLowerCase())
      .includes('content-type'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('expired and invalid session codes are recognized', () => {
  assert.equal(isSessionExpiredError({ code: 'SESSION_REQUIRED' }), true);
  assert.equal(isSessionExpiredError({ code: 'SESSION_INVALID' }), true);
  assert.equal(isSessionExpiredError({ code: 'ACCOUNT_REQUIRED' }), false);
  assert.equal(isSessionExpiredError({ code: 'NETWORK_ERROR' }), false);
  assert.equal(isSessionExpiredError(null), false);
  assert.equal(isSessionExpiredError(undefined), false);
});

test('bootstrap uses a timeout suitable for Render cold starts', async () => {
  const { client, calls } = createClientSpy(() => sessionResponse());

  await ensureSession({ client });

  assert.equal(SESSION_TIMEOUT_MS, 75_000);
  assert.ok(SESSION_TIMEOUT_MS > DEFAULT_TIMEOUT_MS);
  assert.deepEqual(calls[0], ['/sessions', undefined, { timeoutMs: SESSION_TIMEOUT_MS }]);
});
