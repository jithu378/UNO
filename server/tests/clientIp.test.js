import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createClientIpResolver,
  PROXY_SECRET_HEADER,
} from '../src/middleware/clientIp.js';

const SECRET = 'test-proxy-secret';
const ALTERNATE_HEADER = 'x-forwarded-for';

/** Minimal Express-like request mock. */
function createRequest({
  path = '/api/v1/sessions',
  remoteAddress = '203.0.113.9',
  headers = {},
} = {}) {
  return {
    method: 'GET',
    path,
    headers,
    socket: { remoteAddress },
  };
}

function run(resolver, req) {
  return new Promise((resolve) => {
    resolver(req, {}, (error) => resolve({ error, req }));
  });
}

function forwarded({ secret = SECRET, header = 'x-vercel-forwarded-for', ip = '198.51.100.7' } = {}) {
  return { headers: { [header]: ip, [PROXY_SECRET_HEADER]: secret } };
}

test('socket mode resolves the socket IP and ignores forwarded headers', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'socket' });
  const { req } = await run(
    resolver,
    createRequest({ headers: { 'x-vercel-forwarded-for': '1.2.3.4', [PROXY_SECRET_HEADER]: SECRET } }),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('socket mode normalizes IPv4-mapped IPv6 socket addresses', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'socket' });
  const { req } = await run(resolver, createRequest({ remoteAddress: '::ffff:192.0.2.55' }));

  assert.equal(req.clientIp, '192.0.2.55');
  assert.equal(req.clientIpTrusted, false);
});

test('forwarded mode trusts the preferred header when the secret validates', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(resolver, createRequest(forwarded()));

  assert.equal(req.clientIp, '198.51.100.7');
  assert.equal(req.clientIpTrusted, true);
});

test('forwarded mode falls back to the configured header and other allowlisted headers', async () => {
  const resolver = createClientIpResolver({
    clientIpSource: 'forwarded',
    clientIpHeader: 'x-real-ip',
    proxySecret: SECRET,
  });

  const configured = await run(
    resolver,
    createRequest({ headers: { 'x-real-ip': '198.51.100.8', [PROXY_SECRET_HEADER]: SECRET } }),
  );
  assert.equal(configured.req.clientIp, '198.51.100.8');
  assert.equal(configured.req.clientIpTrusted, true);

  const fallback = await run(
    resolver,
    createRequest({ headers: { [ALTERNATE_HEADER]: '198.51.100.9', [PROXY_SECRET_HEADER]: SECRET } }),
  );
  assert.equal(fallback.req.clientIp, '198.51.100.9');
  assert.equal(fallback.req.clientIpTrusted, true);
});

test('x-vercel-forwarded-for wins over x-forwarded-for when both are present', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(resolver, createRequest({
    headers: {
      'x-vercel-forwarded-for': '198.51.100.10',
      [ALTERNATE_HEADER]: '198.51.100.11',
      [PROXY_SECRET_HEADER]: SECRET,
    },
  }));

  assert.equal(req.clientIp, '198.51.100.10');
  assert.equal(req.clientIpTrusted, true);
});

test('forwarded mode normalizes IPv4-mapped IPv6 forwarded addresses', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ ip: '::ffff:198.51.100.12' })),
  );

  assert.equal(req.clientIp, '198.51.100.12');
  assert.equal(req.clientIpTrusted, true);
});

test('forwarded mode keeps the leftmost address of a multi-hop list', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ ip: '198.51.100.13, 10.0.0.1' })),
  );

  assert.equal(req.clientIp, '198.51.100.13');
  assert.equal(req.clientIpTrusted, true);
});

test('a missing secret header makes the request untrusted', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(resolver, createRequest({
    headers: { [ALTERNATE_HEADER]: '198.51.100.14' },
  }));

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a wrong secret value makes the request untrusted', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ secret: 'wrong-secret' })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a spoofed secret shorter than the expected value is rejected without throwing', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ secret: 'x' })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a comma-joined secret header value is rejected', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ secret: `${SECRET}, ${SECRET}` })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a duplicate (Node-joined) secret header is rejected', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest({
      headers: {
        'x-vercel-forwarded-for': '198.51.100.7',
        [PROXY_SECRET_HEADER]: `${SECRET}, ${SECRET}`,
      },
    }),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('an array-valued secret header is rejected', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest({
      headers: {
        'x-vercel-forwarded-for': '198.51.100.7',
        [PROXY_SECRET_HEADER]: [SECRET],
      },
    }),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a malformed forwarded IP falls back to the socket IP', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ ip: '999.999.999.999' })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('a non-IP forwarded value falls back to the socket IP', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ ip: 'not-an-ip' })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('an untrusted request without a usable socket address falls back to the shared bucket', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(resolver, createRequest({ remoteAddress: null }));

  assert.equal(req.clientIp, 'unknown');
  assert.equal(req.clientIpTrusted, false);
});

test('an untrusted request with a malformed socket address falls back to the shared bucket', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: SECRET });
  const { req } = await run(resolver, createRequest({ remoteAddress: '::ffff:zzz' }));

  assert.equal(req.clientIp, 'unknown');
  assert.equal(req.clientIpTrusted, false);
});

test('forwarded mode without a configured secret never trusts headers', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'forwarded', proxySecret: '' });
  const { req } = await run(
    resolver,
    createRequest(forwarded({ secret: SECRET })),
  );

  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('enforcement rejects untrusted API requests with 403', async () => {
  const resolver = createClientIpResolver({
    clientIpSource: 'forwarded',
    proxySecret: SECRET,
    proxyEnforce: true,
  });
  const { error } = await run(resolver, createRequest());

  assert.ok(error instanceof Error);
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, 'UNTRUSTED_PROXY_REQUEST');
});

test('enforcement keeps health-check paths directly reachable without a secret', async () => {
  const resolver = createClientIpResolver({
    clientIpSource: 'forwarded',
    proxySecret: SECRET,
    proxyEnforce: true,
  });

  for (const path of ['/health', '/api/v1/health']) {
    const { error, req } = await run(resolver, createRequest({ path }));
    assert.equal(error, undefined, path);
    assert.equal(req.clientIp, '203.0.113.9');
    assert.equal(req.clientIpTrusted, false);
  }
});

test('enforcement does not reject trusted requests', async () => {
  const resolver = createClientIpResolver({
    clientIpSource: 'forwarded',
    proxySecret: SECRET,
    proxyEnforce: true,
  });
  const { error, req } = await run(resolver, createRequest(forwarded()));

  assert.equal(error, undefined);
  assert.equal(req.clientIp, '198.51.100.7');
  assert.equal(req.clientIpTrusted, true);
});

test('enforcement is inert without a secret (no throw at construction, no rejection)', async () => {
  const resolver = createClientIpResolver({
    clientIpSource: 'forwarded',
    proxySecret: '',
    proxyEnforce: true,
  });
  const { error, req } = await run(resolver, createRequest());

  assert.equal(error, undefined);
  assert.equal(req.clientIp, '203.0.113.9');
  assert.equal(req.clientIpTrusted, false);
});

test('the resolver never attaches state before calling next for API requests', async () => {
  const resolver = createClientIpResolver({ clientIpSource: 'socket' });
  const { req } = await run(resolver, createRequest());

  assert.equal(typeof req.clientIp, 'string');
  assert.equal(req.clientIp.length > 0, true);
  assert.equal(req.clientIpTrusted, false);
});
