import { env } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'umo_session';

/** 400 days, the practical browser cap for cookie lifetime. */
export const SESSION_COOKIE_MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000;

/**
 * Attributes used when setting and clearing the session cookie.
 *
 * `Domain` is intentionally omitted so the cookie stays host-only. The token is
 * never readable by JavaScript (`httpOnly`), is only sent over HTTPS in
 * production (`secure`), and is restricted to same-site requests (`lax`).
 */
export function sessionCookieOptions({ secure = env.isProduction } = {}) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_COOKIE_MAX_AGE_MS,
  };
}

/** Parses a `Cookie` header into a null-prototype name/value map. */
export function parseCookieHeader(header) {
  const cookies = Object.create(null);
  if (typeof header !== 'string' || !header.trim()) return cookies;

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;

    const name = part.slice(0, separator).trim();
    if (!name || Object.hasOwn(cookies, name)) continue;

    let value = part.slice(separator + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    try {
      value = decodeURIComponent(value);
    } catch {
      // Ignore cookies with invalid percent-encoding rather than failing the request.
      continue;
    }
    cookies[name] = value;
  }

  return cookies;
}

/** Returns the raw session token from the request, or null. */
export function readSessionCookie(req) {
  const cookies = parseCookieHeader(req?.headers?.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

/**
 * Sets (or renews) the session cookie. Renewal reuses the same token, so no
 * database write is involved.
 */
export function setSessionCookie(res, token, options = {}) {
  res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions(options));
}

/** Clears the session cookie with the same attributes used to set it. */
export function clearSessionCookie(res, options = {}) {
  const { maxAge: _maxAge, ...attributes } = sessionCookieOptions(options);
  res.clearCookie(SESSION_COOKIE_NAME, attributes);
}
