import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';

function createResponse() {
  const headers = {};
  return {
    headers,
    setHeader(name, value) {
      headers[name] = value;
    },
  };
}

function run(limiter, req, res = createResponse()) {
  return new Promise((resolve) => {
    limiter(req, res, (error) => resolve({ error, res }));
  });
}

function fixedClock(start = 0) {
  let current = start;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
    },
  };
}

test('a fixed window allows the limit and then rejects with Retry-After', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 2,
    windowMs: 60_000,
    now: clock.now,
    autoCleanup: false,
  });

  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error, undefined);
  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error, undefined);

  const { error, res } = await run(limiter, { ip: '1.1.1.1' });
  assert.ok(error);
  assert.equal(error.statusCode, 429);
  assert.equal(error.code, 'RATE_LIMITED');
  assert.equal(res.headers['Retry-After'], '60');
});

test('the window resets after it elapses', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 1_000,
    now: clock.now,
    autoCleanup: false,
  });

  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error, undefined);
  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error.statusCode, 429);

  clock.advance(1_000);
  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error, undefined);
});

test('buckets are independent per key', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    now: clock.now,
    autoCleanup: false,
  });

  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error, undefined);
  assert.equal((await run(limiter, { ip: '2.2.2.2' })).error, undefined);
  assert.equal((await run(limiter, { ip: '1.1.1.1' })).error.statusCode, 429);
});

test('custom key generators are supported', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    keyGenerator: (req) => req.userId,
    now: clock.now,
    autoCleanup: false,
  });

  assert.equal((await run(limiter, { userId: 'a' })).error, undefined);
  assert.equal((await run(limiter, { userId: 'b' })).error, undefined);
  assert.equal((await run(limiter, { userId: 'a' })).error.statusCode, 429);
});

test('the default key prefers the validated client IP over req.ip', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    now: clock.now,
    autoCleanup: false,
  });

  // The proxy connection's socket IP must not merge different clients...
  assert.equal(
    (await run(limiter, { clientIp: '1.1.1.1', ip: '9.9.9.9' })).error,
    undefined,
  );
  assert.equal(
    (await run(limiter, { clientIp: '2.2.2.2', ip: '9.9.9.9' })).error,
    undefined,
  );
  // ...and the same validated IP must share one bucket regardless of req.ip.
  assert.equal(
    (await run(limiter, { clientIp: '1.1.1.1', ip: '8.8.8.8' })).error.statusCode,
    429,
  );
});

test('the default key falls back to req.ip and then to the shared bucket', async () => {
  const clock = fixedClock();

  const ipLimiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    now: clock.now,
    autoCleanup: false,
  });
  assert.equal((await run(ipLimiter, { ip: '3.3.3.3' })).error, undefined);
  assert.equal((await run(ipLimiter, { ip: '3.3.3.3' })).error.statusCode, 429);

  const unknownLimiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    now: clock.now,
    autoCleanup: false,
  });
  assert.equal((await run(unknownLimiter, {})).error, undefined);
  assert.equal((await run(unknownLimiter, {})).error.statusCode, 429);
});

test('memory stays bounded under many unique keys', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 5,
    windowMs: 60_000,
    maxEntries: 2,
    now: clock.now,
    autoCleanup: false,
  });

  for (const ip of ['a', 'b', 'c', 'd']) await run(limiter, { ip });

  assert.ok(limiter.size() <= 2);
});

test('expired buckets are pruned and reset clears state', async () => {
  const clock = fixedClock();
  const limiter = createRateLimiter({
    limit: 5,
    windowMs: 1_000,
    now: clock.now,
    autoCleanup: false,
  });

  await run(limiter, { ip: 'a' });
  await run(limiter, { ip: 'b' });
  assert.equal(limiter.size(), 2);

  clock.advance(1_000);
  await run(limiter, { ip: 'c' });
  limiter.prune();
  assert.equal(limiter.size(), 1);

  limiter.reset();
  assert.equal(limiter.size(), 0);
});

test('an invalid limit is rejected at construction time', () => {
  assert.throws(() => createRateLimiter({ limit: 0 }), TypeError);
  assert.throws(() => createRateLimiter({ limit: 1.5 }), TypeError);
  assert.throws(() => createRateLimiter({ limit: '10' }), TypeError);
});
