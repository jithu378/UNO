/**
 * UMO server session bootstrap.
 *
 * The backend creates an anonymous session or reuses the session identified by
 * the HttpOnly `umo_session` cookie. The browser never reads or stores the raw
 * token; `credentials: 'include'` in the API client is all that is needed.
 */

import { API_ERROR_CODES, ApiError, apiClient } from './client.js';

/**
 * Render free instances can take about a minute to wake, so session bootstrap
 * deliberately waits longer than the standard API timeout.
 */
export const SESSION_TIMEOUT_MS = 75_000;

let inFlightSession = null;

/** Allowlists the documented session representation returned by the backend. */
function toSessionResult({ data, meta } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || typeof data.hasAccount !== 'boolean') {
    throw new ApiError({
      code: API_ERROR_CODES.INVALID_RESPONSE,
      message: 'The server returned an unexpected session response.',
      requestId: meta?.requestId ?? null,
    });
  }

  return {
    hasAccount: data.hasAccount,
    createdAt: data.createdAt ?? null,
    expiresAt: data.expiresAt ?? null,
    requestId: meta?.requestId ?? null,
  };
}

/**
 * Ensures a server session exists for this browser.
 *
 * Concurrent callers share the same in-flight request, including React
 * StrictMode's development remount. The promise is cleared as soon as it
 * settles, so a failed bootstrap can be retried rather than cached.
 */
export function ensureSession({ client = apiClient, timeoutMs = SESSION_TIMEOUT_MS } = {}) {
  if (inFlightSession) return inFlightSession;

  const request = client.post('/sessions', undefined, { timeoutMs })
    .then(toSessionResult)
    .finally(() => {
      if (inFlightSession === request) inFlightSession = null;
    });

  inFlightSession = request;
  return request;
}
