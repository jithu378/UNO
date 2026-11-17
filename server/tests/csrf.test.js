import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequireSameOrigin } from '../src/middleware/csrf.js';

const ALLOWED = 'https://umo.example.com';

function createRequest(method, headers = {}) {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return {
    method,
    headers: normalized,
    get(name) {
      return normalized[name.toLowerCase()];
    },
  };
}

function run(middleware, req) {
  return new Promise((resolve) => {
    middleware(req, {}, (error) => resolve(error));
  });
}

function guard(overrides = {}) {
  return createRequireSameOrigin({
    allowedOrigins: [ALLOWED],
    isProduction: false,
    ...overrides,
  });
}

test('safe methods pass without an Origin header', async () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    assert.equal(await run(guard({ isProduction: true }), createRequest(method)), undefined);
  }
});

test('unsafe methods require an allowlisted Origin', async () => {
  const middleware = guard();

  assert.equal(
    await run(middleware, createRequest('POST', { origin: ALLOWED, 'content-type': 'application/json' })),
    undefined,
  );

  const blocked = await run(middleware, createRequest('DELETE', { origin: 'https://evil.example.com' }));
  assert.ok(blocked);
  assert.equal(blocked.statusCode, 403);
  assert.equal(blocked.code, 'ORIGIN_NOT_ALLOWED');
});

test('a missing Origin is rejected in production but tolerated in development', async () => {
  const production = await run(guard({ isProduction: true }), createRequest('POST'));
  assert.ok(production);
  assert.equal(production.statusCode, 403);
  assert.equal(production.code, 'ORIGIN_NOT_ALLOWED');

  assert.equal(await run(guard({ isProduction: false }), createRequest('POST')), undefined);
});

test('JSON bodies must be sent as application/json', async () => {
  const middleware = guard();
  const body = JSON.stringify({ displayName: 'Player' });

  const plainText = await run(
    middleware,
    createRequest('POST', {
      origin: ALLOWED,
      'content-type': 'text/plain',
      'content-length': String(body.length),
    }),
  );
  assert.ok(plainText);
  assert.equal(plainText.statusCode, 415);
  assert.equal(plainText.code, 'UNSUPPORTED_MEDIA_TYPE');

  const form = await run(
    middleware,
    createRequest('POST', {
      origin: ALLOWED,
      'content-type': 'application/x-www-form-urlencoded',
      'content-length': String(body.length),
    }),
  );
  assert.equal(form.statusCode, 415);

  assert.equal(
    await run(
      middleware,
      createRequest('POST', {
        origin: ALLOWED,
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(body.length),
      }),
    ),
    undefined,
  );
});

test('requests without a body do not need a JSON content type', async () => {
  assert.equal(
    await run(guard(), createRequest('POST', { origin: ALLOWED })),
    undefined,
  );

  assert.equal(
    await run(guard(), createRequest('POST', { origin: ALLOWED, 'content-length': '0' })),
    undefined,
  );
});

test('DELETE requests are protected by the Origin check only', async () => {
  assert.equal(
    await run(guard(), createRequest('DELETE', { origin: ALLOWED })),
    undefined,
  );

  const blocked = await run(guard(), createRequest('DELETE', { origin: 'https://evil.example.com' }));
  assert.equal(blocked.statusCode, 403);
});
