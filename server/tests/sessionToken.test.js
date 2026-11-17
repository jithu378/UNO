import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  generateSessionToken,
  hashSessionToken,
  isValidSessionToken,
  SESSION_TOKEN_LENGTH,
  SESSION_TOKEN_PATTERN,
} from '../src/utils/sessionToken.js';

test('generated tokens are 43-character base64url strings', () => {
  for (let index = 0; index < 50; index += 1) {
    const token = generateSessionToken();
    assert.equal(token.length, SESSION_TOKEN_LENGTH);
    assert.match(token, SESSION_TOKEN_PATTERN);
    assert.equal(isValidSessionToken(token), true);
  }
});

test('generated tokens are unique', () => {
  const tokens = new Set();
  for (let index = 0; index < 500; index += 1) tokens.add(generateSessionToken());
  assert.equal(tokens.size, 500);
});

test('hashing is deterministic SHA-256 hex and never equals the token', () => {
  const token = generateSessionToken();
  const hash = hashSessionToken(token);

  assert.equal(hash, hashSessionToken(token));
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, token);
  assert.equal(hash, createHash('sha256').update(token, 'utf8').digest('hex'));
});

test('validation rejects malformed values without throwing', () => {
  for (const value of [undefined, null, '', 'short', 'a'.repeat(44), 'a'.repeat(42), 'has space'.padEnd(43, 'a'), '!'.repeat(43), 12345, {}]) {
    assert.equal(isValidSessionToken(value), false);
  }
});
