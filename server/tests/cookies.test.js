import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearSessionCookie,
  parseCookieHeader,
  readSessionCookie,
  sessionCookieOptions,
  setSessionCookie,
  SESSION_COOKIE_MAX_AGE_MS,
  SESSION_COOKIE_NAME,
} from '../src/utils/cookies.js';
import { generateSessionToken } from '../src/utils/sessionToken.js';

function createFakeResponse() {
  const calls = [];
  return {
    calls,
    cookie(...args) {
      calls.push(['cookie', ...args]);
    },
    clearCookie(...args) {
      calls.push(['clearCookie', ...args]);
    },
  };
}

test('session cookie uses the approved persistent attributes', () => {
  assert.equal(SESSION_COOKIE_NAME, 'umo_session');
  assert.equal(SESSION_COOKIE_MAX_AGE_MS, 400 * 24 * 60 * 60 * 1000);

  const options = sessionCookieOptions();
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, '/');
  assert.equal(options.maxAge, SESSION_COOKIE_MAX_AGE_MS);
  assert.equal(options.secure, false);
  assert.equal(Object.hasOwn(options, 'domain'), false);

  assert.equal(sessionCookieOptions({ secure: true }).secure, true);
});

test('setSessionCookie writes the token with HttpOnly, SameSite=Lax and a 400-day Max-Age', () => {
  const res = createFakeResponse();
  const token = generateSessionToken();

  setSessionCookie(res, token, { secure: true });

  assert.equal(res.calls.length, 1);
  const [method, name, value, options] = res.calls[0];
  assert.equal(method, 'cookie');
  assert.equal(name, 'umo_session');
  assert.equal(value, token);
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, '/');
  assert.equal(options.maxAge, SESSION_COOKIE_MAX_AGE_MS);
});

test('clearSessionCookie uses matching attributes and no Max-Age', () => {
  const res = createFakeResponse();

  clearSessionCookie(res, { secure: true });

  const [method, name, options] = res.calls[0];
  assert.equal(method, 'clearCookie');
  assert.equal(name, 'umo_session');
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, '/');
  assert.equal(Object.hasOwn(options, 'maxAge'), false);
  assert.equal(Object.hasOwn(options, 'domain'), false);
});

test('parseCookieHeader parses, decodes, and keeps the first duplicate', () => {
  const cookies = parseCookieHeader('umo_session=abc; theme=dark; theme=light; quoted="a b"; encoded=a%20b');

  assert.equal(cookies.umo_session, 'abc');
  assert.equal(cookies.theme, 'dark');
  assert.equal(cookies.quoted, 'a b');
  assert.equal(cookies.encoded, 'a b');
});

test('parseCookieHeader ignores malformed fragments and invalid encoding', () => {
  const cookies = parseCookieHeader('flag; =empty; bad=%E0%A4%A; good=1');

  assert.equal(cookies.good, '1');
  assert.equal(Object.hasOwn(cookies, 'flag'), false);
  assert.equal(Object.hasOwn(cookies, ''), false);
  assert.equal(Object.hasOwn(cookies, 'bad'), false);
  assert.equal(Object.getPrototypeOf(cookies), null);
});

test('parseCookieHeader handles missing or non-string headers', () => {
  for (const value of [undefined, null, '', 123, {}]) {
    const cookies = parseCookieHeader(value);
    assert.deepEqual(Object.keys(cookies), []);
  }
});

test('readSessionCookie reads only the session cookie', () => {
  assert.equal(
    readSessionCookie({ headers: { cookie: 'theme=dark; umo_session=token-value' } }),
    'token-value',
  );
  assert.equal(readSessionCookie({ headers: {} }), null);
  assert.equal(readSessionCookie({}), null);
});
