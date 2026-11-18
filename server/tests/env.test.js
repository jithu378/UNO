import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvironment } from '../src/config/env.js';

test('parses safe defaults when variables are absent', () => {
  const parsed = parseEnvironment({});
  assert.equal(parsed.environment, 'development');
  assert.equal(parsed.isProduction, false);
  assert.equal(parsed.port, 3001);
  assert.equal(parsed.logLevel, 'info');
  assert.equal(parsed.trustProxy, 1);
  assert.equal(parsed.publicOrigin, '');
  assert.equal(parsed.mongoUri, '');
  assert.deepEqual(parsed.corsOrigins, ['http://localhost:5173', 'http://127.0.0.1:5173']);
});

test('parses a complete production configuration', () => {
  const parsed = parseEnvironment({
    NODE_ENV: 'production',
    PORT: '8080',
    LOG_LEVEL: 'warn',
    TRUST_PROXY: '0',
    PUBLIC_ORIGIN: 'https://umo.example.com/',
    MONGODB_URI: 'mongodb+srv://user:secret@cluster.example.com/umo?retryWrites=true',
  });
  assert.equal(parsed.environment, 'production');
  assert.equal(parsed.isProduction, true);
  assert.equal(parsed.port, 8080);
  assert.equal(parsed.logLevel, 'warn');
  assert.equal(parsed.trustProxy, 0);
  assert.equal(parsed.publicOrigin, 'https://umo.example.com');
  assert.deepEqual(parsed.corsOrigins, ['https://umo.example.com']);
  assert.equal(
    parsed.mongoUri,
    'mongodb+srv://user:secret@cluster.example.com/umo?retryWrites=true',
  );
});

test('CORS_ORIGINS adds exact origins to PUBLIC_ORIGIN without duplicates', () => {
  const parsed = parseEnvironment({
    PUBLIC_ORIGIN: 'https://umo.example.com',
    CORS_ORIGINS: ' https://umo.example.com/ , https://www.umo.example.com,http://localhost:5173/ ',
  });

  assert.deepEqual(parsed.corsOrigins, [
    'https://umo.example.com',
    'https://www.umo.example.com',
    'http://localhost:5173',
  ]);
});

test('production has no implicit CORS origins', () => {
  const parsed = parseEnvironment({ NODE_ENV: 'production' });
  assert.deepEqual(parsed.corsOrigins, []);
});

test('invalid CORS_ORIGINS entries fail fast', () => {
  assert.throws(() => parseEnvironment({ CORS_ORIGINS: 'not-a-url' }), /CORS_ORIGINS/);
  assert.throws(() => parseEnvironment({ CORS_ORIGINS: 'ftp://example.com' }), /CORS_ORIGINS/);
});

test('MONGODB_URI accepts both driver schemes and is trimmed', () => {
  assert.equal(
    parseEnvironment({ MONGODB_URI: '  mongodb://127.0.0.1:27017/umo  ' }).mongoUri,
    'mongodb://127.0.0.1:27017/umo',
  );
  assert.equal(
    parseEnvironment({ MONGODB_URI: 'mongodb+srv://cluster.example.com/umo' }).mongoUri,
    'mongodb+srv://cluster.example.com/umo',
  );
});

test('invalid values fail fast with clear messages', () => {
  assert.throws(() => parseEnvironment({ PORT: '70000' }), /PORT/);
  assert.throws(() => parseEnvironment({ PORT: 'not-a-port' }), /PORT/);
  assert.throws(() => parseEnvironment({ NODE_ENV: 'staging' }), /NODE_ENV/);
  assert.throws(() => parseEnvironment({ LOG_LEVEL: 'verbose' }), /LOG_LEVEL/);
  assert.throws(() => parseEnvironment({ TRUST_PROXY: 'maybe' }), /TRUST_PROXY/);
  assert.throws(() => parseEnvironment({ PUBLIC_ORIGIN: 'not-a-url' }), /PUBLIC_ORIGIN/);
  assert.throws(() => parseEnvironment({ MONGODB_URI: 'postgres://nope' }), /MONGODB_URI/);
  assert.throws(() => parseEnvironment({ MONGODB_URI: 'not-a-uri' }), /MONGODB_URI/);
});

test('an empty MONGODB_URI is treated as unset, not as an error', () => {
  const parsed = parseEnvironment({ MONGODB_URI: '   ' });
  assert.equal(parsed.mongoUri, '');
});

test('client IP resolution defaults to socket mode with the Vercel header preferred', () => {
  const parsed = parseEnvironment({});
  assert.equal(parsed.clientIpSource, 'socket');
  assert.equal(parsed.clientIpHeader, 'x-vercel-forwarded-for');
  assert.equal(parsed.proxySecret, '');
  assert.equal(parsed.proxyEnforce, false);
});

test('parses the full forwarded proxy configuration', () => {
  const parsed = parseEnvironment({
    NODE_ENV: 'production',
    CLIENT_IP_SOURCE: 'forwarded',
    CLIENT_IP_HEADER: 'x-real-ip',
    UMO_PROXY_SECRET: 'secret-value',
    PROXY_ENFORCE: 'true',
  });
  assert.equal(parsed.clientIpSource, 'forwarded');
  assert.equal(parsed.clientIpHeader, 'x-real-ip');
  assert.equal(parsed.proxySecret, 'secret-value');
  assert.equal(parsed.proxyEnforce, true);
});

test('PROXY_ENFORCE accepts 0/1/false/true and is case-insensitive', () => {
  assert.equal(parseEnvironment({ PROXY_ENFORCE: '0' }).proxyEnforce, false);
  assert.equal(parseEnvironment({ PROXY_ENFORCE: 'false' }).proxyEnforce, false);
  assert.equal(
    parseEnvironment({
      PROXY_ENFORCE: '1',
      CLIENT_IP_SOURCE: 'forwarded',
      UMO_PROXY_SECRET: 's',
    }).proxyEnforce,
    true,
  );
  assert.equal(
    parseEnvironment({
      PROXY_ENFORCE: 'True',
      CLIENT_IP_SOURCE: 'forwarded',
      UMO_PROXY_SECRET: 's',
    }).proxyEnforce,
    true,
  );
});

test('the proxy secret is not trimmed so it matches the header exactly', () => {
  const parsed = parseEnvironment({ UMO_PROXY_SECRET: ' padded ' });
  assert.equal(parsed.proxySecret, ' padded ');
});

test('forwarded mode is allowed outside production without a secret', () => {
  const parsed = parseEnvironment({ CLIENT_IP_SOURCE: 'forwarded' });
  assert.equal(parsed.clientIpSource, 'forwarded');
  assert.equal(parsed.proxySecret, '');
});

test('invalid proxy configuration values fail fast', () => {
  assert.throws(() => parseEnvironment({ CLIENT_IP_SOURCE: 'xff' }), /CLIENT_IP_SOURCE/);
  assert.throws(
    () => parseEnvironment({ CLIENT_IP_HEADER: 'x-forwarded-host' }),
    /CLIENT_IP_HEADER/,
  );
  assert.throws(() => parseEnvironment({ PROXY_ENFORCE: 'maybe' }), /PROXY_ENFORCE/);
});

test('PROXY_ENFORCE=true without a secret refuses to start', () => {
  assert.throws(
    () => parseEnvironment({ PROXY_ENFORCE: 'true' }),
    /PROXY_ENFORCE=true requires UMO_PROXY_SECRET/,
  );
});

test('PROXY_ENFORCE=true in socket mode refuses to start', () => {
  assert.throws(
    () => parseEnvironment({ PROXY_ENFORCE: 'true', UMO_PROXY_SECRET: 'secret' }),
    /PROXY_ENFORCE=true requires CLIENT_IP_SOURCE=forwarded/,
  );
});

test('production with forwarded-IP mode and no secret refuses to start', () => {
  assert.throws(
    () => parseEnvironment({ NODE_ENV: 'production', CLIENT_IP_SOURCE: 'forwarded' }),
    /CLIENT_IP_SOURCE=forwarded requires UMO_PROXY_SECRET/,
  );
});

test('production with forwarded-IP mode and a secret starts', () => {
  const parsed = parseEnvironment({
    NODE_ENV: 'production',
    CLIENT_IP_SOURCE: 'forwarded',
    UMO_PROXY_SECRET: 'secret',
  });
  assert.equal(parsed.clientIpSource, 'forwarded');
});
