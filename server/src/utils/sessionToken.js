import { createHash, randomBytes } from 'node:crypto';

/** 256 bits of entropy, encoded as 43 base64url characters. */
export const SESSION_TOKEN_BYTES = 32;
export const SESSION_TOKEN_LENGTH = 43;
export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Generates an opaque session token with a cryptographically secure random
 * source. Tokens are never accepted from clients and are only ever delivered
 * back in the HttpOnly session cookie.
 */
export function generateSessionToken() {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

/** True when the value has the exact shape of a generated session token. */
export function isValidSessionToken(value) {
  return typeof value === 'string' && SESSION_TOKEN_PATTERN.test(value);
}

/**
 * SHA-256 digest stored in MongoDB instead of the raw token.
 *
 * A fast hash is appropriate here: tokens carry 256 bits of random entropy, so
 * there is no low-entropy secret to brute-force. Only the digest is persisted.
 */
export function hashSessionToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
