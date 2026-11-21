/**
 * Logout for the current device.
 *
 * The backend revokes only the current session; the player account and any
 * other device sessions are untouched. Local profile data is cleared only
 * after the server confirms the logout, so a failed request never makes the
 * client look signed out while the session is still active.
 */

import { apiClient } from './client.js';
import { clearCachedPlayerProfile } from '../utils/playerProfileStorage.js';

const LOGOUT_ERROR_MESSAGES = Object.freeze({
  DATABASE_UNAVAILABLE: 'The UMO server is temporarily unavailable. Please try again.',
  RATE_LIMITED: 'Too many logout attempts. Wait a moment and try again.',
  SESSION_REQUIRED: 'Your game session has already expired.',
  SESSION_INVALID: 'Your game session is no longer valid.',
  NETWORK_ERROR: 'The UMO server could not be reached. Check your connection and try again.',
  REQUEST_TIMEOUT: 'The server took too long to respond. Please try again.',
  HTTP_ERROR: 'The server could not log you out. Please try again.',
  INVALID_RESPONSE: 'The server returned an unexpected response. Please try again.',
});

let inFlightLogout = null;

/**
 * Revokes the current session and then clears this device's cached profile.
 *
 * Concurrent calls share one request, including a rapid double tap. The
 * promise is cleared when it settles so a failed logout can be retried.
 */
export function logoutCurrentDevice({
  client = apiClient,
  clearProfileCache = clearCachedPlayerProfile,
} = {}) {
  if (inFlightLogout) return inFlightLogout;

  const request = (async () => {
    await client.delete('/sessions/current');

    const cacheCleared = clearProfileCache();
    if (!cacheCleared) {
      // The server has confirmed the logout, so the player must not be kept in
      // an authenticated view. The account-link marker still prevents a stale
      // cached profile from being migrated into a new account on next startup.
      console.error('The UMO session ended, but the cached player profile could not be cleared.');
    }

    return { cacheCleared };
  })().finally(() => {
    if (inFlightLogout === request) inFlightLogout = null;
  });

  inFlightLogout = request;
  return request;
}

/** Player-safe copy for a failed logout request. */
export function getLogoutErrorMessage(error) {
  return LOGOUT_ERROR_MESSAGES[error?.code]
    ?? 'You could not be logged out. Please try again.';
}
