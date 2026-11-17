import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createCorsMiddleware } from '../src/middleware/cors.js';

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

function createResponse(onEnd = () => {}) {
  const headers = {};
  const varied = [];
  return {
    headers,
    varied,
    statusCode: 200,
    ended: false,
    setHeader(name, value) {
      headers[name] = value;
    },
    vary(name) {
      varied.push(name);
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    end() {
      this.ended = true;
      onEnd();
    },
  };
}

function run(middleware, req) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      resolve({ error, req, res });
    };
    const res = createResponse(() => finish(undefined));
    middleware(req, res, finish);
  });
}

function corsFor(overrides = {}) {
  return createCorsMiddleware({ allowedOrigins: [ALLOWED], ...overrides });
}

test('allowed origins receive credentialed CORS headers and Vary', async () => {
  const { error, res } = await run(corsFor(), createRequest('GET', { origin: ALLOWED }));

  assert.equal(error, undefined);
  assert.equal(res.headers['Access-Control-Allow-Origin'], ALLOWED);
  assert.equal(res.headers['Access-Control-Allow-Credentials'], 'true');
  assert.deepEqual(res.varied, ['Origin']);
});

test('disallowed origins receive no CORS grant', async () => {
  const { error, res } = await run(
    corsFor(),
    createRequest('GET', { origin: 'https://evil.example.com' }),
  );

  assert.equal(error, undefined);
  assert.equal(Object.hasOwn(res.headers, 'Access-Control-Allow-Origin'), false);
  assert.equal(Object.hasOwn(res.headers, 'Access-Control-Allow-Credentials'), false);
});

test('preflight for an allowed origin is answered before routing', async () => {
  const { error, res } = await run(corsFor(), createRequest('OPTIONS', { origin: ALLOWED }));

  assert.equal(error, undefined);
  assert.equal(res.statusCode, 204);
  assert.equal(res.ended, true);
  assert.match(res.headers['Access-Control-Allow-Methods'], /POST/);
  assert.match(res.headers['Access-Control-Allow-Headers'], /Content-Type/);
  assert.equal(res.headers['Access-Control-Max-Age'], '600');
  assert.equal(res.headers['Access-Control-Allow-Origin'], ALLOWED);
});

test('preflight for a disallowed origin is rejected', async () => {
  const { error } = await run(
    corsFor(),
    createRequest('OPTIONS', { origin: 'https://evil.example.com' }),
  );

  assert.ok(error);
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, 'ORIGIN_NOT_ALLOWED');
});

test('preflight without an Origin is still answered without a grant', async () => {
  const { error, res } = await run(corsFor(), createRequest('OPTIONS'));

  assert.equal(error, undefined);
  assert.equal(res.statusCode, 204);
  assert.equal(Object.hasOwn(res.headers, 'Access-Control-Allow-Origin'), false);
});

test('CORS never returns a wildcard origin', async () => {
  const { res } = await run(corsFor(), createRequest('GET', { origin: ALLOWED }));
  assert.notEqual(res.headers['Access-Control-Allow-Origin'], '*');
});

test('the application wires CORS and CSRF around the API routes', async () => {
  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const origin = 'http://localhost:5173';
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const preflight = await fetch(`${baseUrl}/api/v1/sessions`, {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');

    const crossSite = await fetch(`${baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    });
    assert.equal(crossSite.status, 403);
    assert.equal((await crossSite.json()).error.code, 'ORIGIN_NOT_ALLOWED');

    const sameOrigin = await fetch(`${baseUrl}/api/v1/sessions`, {
      method: 'POST',
      headers: { origin },
    });
    assert.equal(sameOrigin.status, 503);
    assert.equal((await sameOrigin.json()).error.code, 'DATABASE_UNAVAILABLE');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
