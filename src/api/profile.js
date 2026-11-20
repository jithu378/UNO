/**
 * Player profile editing.
 *
 * The server is the source of truth: only `displayName` and `avatarId` are ever
 * sent, and the confirmed response is the only value written to the local
 * cache. Player ID and creation time remain server-owned and immutable.
 */

import { apiClient } from './client.js';
import { toPlayerProfile } from './players.js';
import { cacheServerPlayerProfile } from '../utils/playerProfileStorage.js';

const PROFILE_UPDATE_ERROR_MESSAGES = Object.freeze({
  ACCOUNT_REQUIRED: 'Your browser session is not linked to a player account. Reload the app and try again.',
  SESSION_REQUIRED: 'Your game session is missing or has expired. Reload the app and try again.',
  SESSION_INVALID: 'Your game session is no longer valid. Reload the app and try again.',
  NETWORK_ERROR: 'The UMO server could not be reached. Check your connection and try again.',
  REQUEST_TIMEOUT: 'The server took too long to respond. Please try again.',
  RATE_LIMITED: 'Too many profile updates. Wait a moment and try again.',
  HTTP_ERROR: 'The server could not save your profile. Please try again.',
  INVALID_RESPONSE: 'The server returned an unexpected response. Please try again.',
});

let inFlightProfileUpdate = null;
let inFlightProfileSave = null;

/**
 * Sends an allowlisted profile update and validates the server response.
 *
 * Concurrent submissions share one request; the promise is cleared when it
 * settles so a failed update can be retried after correcting the form.
 */
export function updatePlayerProfile({ displayName, avatarId, client = apiClient } = {}) {
  if (inFlightProfileUpdate) return inFlightProfileUpdate;

  const body = {};
  if (displayName !== undefined) body.displayName = displayName;
  if (avatarId !== undefined) body.avatarId = avatarId;

  const request = (async () => {
    const { data, meta } = await client.patch('/players/me', body);
    return toPlayerProfile({ data, meta });
  })().finally(() => {
    if (inFlightProfileUpdate === request) inFlightProfileUpdate = null;
  });

  inFlightProfileUpdate = request;
  return request;
}

/**
 * Updates the profile and caches only the confirmed server representation.
 *
 * A rejected request never reaches the cache, so previously cached profile
 * data is preserved exactly as it was.
 */
export function savePlayerProfileChanges({
  displayName,
  avatarId,
  client = apiClient,
} = {}) {
  if (inFlightProfileSave) return inFlightProfileSave;

  const request = (async () => {
    const profile = await updatePlayerProfile({ displayName, avatarId, client });
    return cacheServerPlayerProfile(profile);
  })().finally(() => {
    if (inFlightProfileSave === request) inFlightProfileSave = null;
  });

  inFlightProfileSave = request;
  return request;
}

/**
 * Maps backend profile-update failures to the edit form's field keys. Backend
 * validation messages are player-safe; technical failures use stable UI copy.
 */
export function getProfileUpdateErrors(error) {
  const fieldErrors = {};

  if (error?.code === 'VALIDATION_ERROR') {
    const fields = error.details?.fields;
    if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
      for (const [name, message] of Object.entries(fields)) {
        if (typeof message !== 'string' || !message) continue;

        const field = name === 'avatarId' ? 'avatar' : name;
        if (field === 'displayName' || field === 'avatar') {
          fieldErrors[field] = message;
        } else {
          fieldErrors.form = message;
        }
      }
    }

    if (Object.keys(fieldErrors).length === 0) {
      fieldErrors.form = 'Please check your profile details and try again.';
    }
    return fieldErrors;
  }

  fieldErrors.form = PROFILE_UPDATE_ERROR_MESSAGES[error?.code]
    ?? 'Your profile could not be saved. Please try again.';
  return fieldErrors;
}
