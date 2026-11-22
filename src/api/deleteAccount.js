/**
 * Permanent account deletion for the signed-in player.
 *
 * The backend deletes the player document and every linked session in one
 * transaction. Local account data is cleared only after the server confirms the
 * deletion, so a retryable failure never hides a still-existing account. A
 * terminal 401/403 means the session can no longer prove ownership: local data
 * is cleared and the player returns to onboarding, but deletion is never
 * reported as confirmed.
 */

import { apiClient } from './client.js';
import { clearCachedPlayerProfile } from '../utils/playerProfileStorage.js';
import { clearDOB } from '../utils/dobStorage.js';

export const ACCOUNT_DELETION_STATUS = Object.freeze({
  DELETED: 'deleted',
  SESSION_ENDED: 'session-ended',
});

const ACCOUNT_DELETION_ERROR_MESSAGES = Object.freeze({
  DATABASE_UNAVAILABLE: 'The UMO server is temporarily unavailable. Please try again.',
  RATE_LIMITED: 'Too many account deletion attempts. Wait a moment and try again.',
  NETWORK_ERROR: 'The UMO server could not be reached. Check your connection and try again.',
  REQUEST_TIMEOUT: 'The server took too long to respond. Please try again.',
  HTTP_ERROR: 'Your account could not be deleted. Please try again.',
  INVALID_RESPONSE: 'The server returned an unexpected response. Please try again.',
  INTERNAL_ERROR: 'Your account could not be deleted. Please try again.',
  SESSION_REQUIRED: 'Your game session is no longer available.',
  ACCOUNT_REQUIRED: 'Your player account is no longer available on this session.',
});

let inFlightDeletion = null;

/**
 * A missing or unbound session is terminal for this attempt. The server will
 * never accept the deletion, so the client must stop presenting an
 * authenticated account instead of retrying forever.
 */
export function isTerminalAccountDeletionError(error) {
  return (error?.status === 401 && error?.code === 'SESSION_REQUIRED')
    || (error?.status === 403 && error?.code === 'ACCOUNT_REQUIRED');
}

function clearLocalAccountData({ clearProfileCache, clearLocalDOB }) {
  // The profile also removes the account-linked marker, so it must be cleared
  // before the date of birth no longer identifies an owned account.
  const profileCleared = clearProfileCache();
  if (!profileCleared) {
    console.error('The UMO account was deleted, but the cached player profile could not be cleared.');
  }

  const dobCleared = clearLocalDOB();
  if (!dobCleared) {
    console.error('The UMO account was deleted, but the cached date of birth could not be cleared.');
  }

  return profileCleared && dobCleared;
}

/**
 * Permanently deletes the authenticated account.
 *
 * Concurrent calls share one request, including a rapid double tap. The
 * promise is cleared when it settles so a retryable failure can be retried.
 * This function never calls the logout endpoint and never creates a session:
 * the existing session cookie is the only credential.
 */
export function deletePlayerAccount({
  client = apiClient,
  clearProfileCache = clearCachedPlayerProfile,
  clearLocalDOB = clearDOB,
} = {}) {
  if (inFlightDeletion) return inFlightDeletion;

  const request = (async () => {
    try {
      await client.delete('/players/me');
    } catch (error) {
      if (!isTerminalAccountDeletionError(error)) throw error;

      // The account can no longer be proven from this session. Clear what this
      // device cached and let the app return to date-of-birth onboarding.
      clearLocalAccountData({ clearProfileCache, clearLocalDOB });
      return { status: ACCOUNT_DELETION_STATUS.SESSION_ENDED };
    }

    const cacheCleared = clearLocalAccountData({ clearProfileCache, clearLocalDOB });
    return { status: ACCOUNT_DELETION_STATUS.DELETED, cacheCleared };
  })().finally(() => {
    if (inFlightDeletion === request) inFlightDeletion = null;
  });

  inFlightDeletion = request;
  return request;
}

/** Player-safe copy for a deletion attempt that can be retried. */
export function getAccountDeletionErrorMessage(error) {
  return ACCOUNT_DELETION_ERROR_MESSAGES[error?.code]
    ?? 'Your account could not be deleted. Please try again.';
}
