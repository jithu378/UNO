/**
 * Username availability and username writes.
 *
 * Availability is advisory; the backend's unique index and eligibility rules
 * remain authoritative. Availability responses are validated and stale checks
 * are handled by the debounce controller in `utils/usernameAvailability.js`.
 */

import { API_ERROR_CODES, ApiError, apiClient } from './client.js';
import { toPlayerProfile } from './players.js';
import {
  cacheServerPlayerProfile,
  normalizeUsername,
} from '../utils/playerProfileStorage.js';

const USERNAME_UPDATE_ERROR_MESSAGES = Object.freeze({
  USERNAME_TAKEN: 'That username is already taken. Choose another one.',
  USERNAME_ALREADY_SET: 'This account already has a username. Reload the app and try again.',
  USERNAME_NOT_SET: 'Set an initial username before changing it.',
  USERNAME_UNCHANGED: 'Choose a different username.',
  USERNAME_CHANGE_NOT_ELIGIBLE: 'This account is not eligible to change its username yet.',
  USERNAME_CHANGE_CONFLICT: 'Your account changed while processing the request. Please try again.',
  ACCOUNT_REQUIRED: 'Your browser session is not linked to a player account. Reload the app and try again.',
  SESSION_REQUIRED: 'Your game session is missing or has expired. Reload the app and try again.',
  SESSION_INVALID: 'Your game session is no longer valid. Reload the app and try again.',
  NETWORK_ERROR: 'The UMO server could not be reached. Check your connection and try again.',
  REQUEST_TIMEOUT: 'The server took too long to respond. Please try again.',
  RATE_LIMITED: 'Too many username changes. Wait a moment and try again.',
  HTTP_ERROR: 'The server could not update your username. Please try again.',
  INVALID_RESPONSE: 'The server returned an unexpected response. Please try again.',
});

const AVAILABILITY_ERROR_MESSAGES = Object.freeze({
  ACCOUNT_REQUIRED: 'Your browser session is not linked to a player account. Reload the app and try again.',
  SESSION_REQUIRED: 'Your game session is missing or has expired. Reload the app and try again.',
  SESSION_INVALID: 'Your game session is no longer valid. Reload the app and try again.',
  NETWORK_ERROR: 'The UMO server could not be reached. Check your connection and try again.',
  REQUEST_TIMEOUT: 'The server took too long to respond. Please try again.',
  RATE_LIMITED: 'Too many availability checks. Wait a moment and try again.',
  HTTP_ERROR: 'Availability could not be checked. Please try again.',
  INVALID_RESPONSE: 'The server returned an unexpected availability response. Please try again.',
});

let inFlightUsernameUpdate = null;
let inFlightUsernameSave = null;

/** Validates and allowlists the advisory availability representation. */
export function toUsernameAvailability({ data, meta } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || typeof data.username !== 'string' || !data.username
    || typeof data.available !== 'boolean') {
    throw new ApiError({
      code: API_ERROR_CODES.INVALID_RESPONSE,
      message: 'The server returned an unexpected username availability response.',
      requestId: meta?.requestId ?? null,
    });
  }

  return { username: data.username, available: data.available };
}

/** Checks availability through `GET /usernames/:username/availability`. */
export async function checkUsernameAvailability(username, { client = apiClient, signal } = {}) {
  const normalized = normalizeUsername(username);
  if (!normalized) throw new TypeError('A username is required to check availability.');

  const { data, meta } = await client.get(
    `/usernames/${encodeURIComponent(normalized)}/availability`,
    { signal },
  );
  return toUsernameAvailability({ data, meta });
}

/**
 * Registers the first username with POST or changes an existing one with PUT.
 *
 * The choice follows the server-confirmed current username, never a locally
 * invented eligibility state. Concurrent writes share one request.
 */
export function updatePlayerUsername({ username, currentUsername, client = apiClient } = {}) {
  if (inFlightUsernameUpdate) return inFlightUsernameUpdate;

  const normalized = normalizeUsername(username);
  const isFirstRegistration = !normalizeUsername(currentUsername);

  const request = (async () => {
    const { data, meta } = isFirstRegistration
      ? await client.post('/players/me/username', { username: normalized })
      : await client.put('/players/me/username', { username: normalized });
    return toPlayerProfile({ data, meta });
  })().finally(() => {
    if (inFlightUsernameUpdate === request) inFlightUsernameUpdate = null;
  });

  inFlightUsernameUpdate = request;
  return request;
}

/**
 * Writes the username and caches only the confirmed server profile. A failed
 * request never touches the existing cached profile.
 */
export function saveUsernameChange({
  username,
  currentUsername,
  client = apiClient,
} = {}) {
  if (inFlightUsernameSave) return inFlightUsernameSave;

  const request = (async () => {
    const profile = await updatePlayerUsername({ username, currentUsername, client });
    return cacheServerPlayerProfile(profile);
  })().finally(() => {
    if (inFlightUsernameSave === request) inFlightUsernameSave = null;
  });

  inFlightUsernameSave = request;
  return request;
}

/**
 * Maps backend username-write failures to the username form. Unknown technical
 * details are replaced with stable UI copy.
 */
export function getUsernameUpdateErrors(error) {
  const fieldErrors = {};

  if (error?.code === 'VALIDATION_ERROR') {
    const fields = error.details?.fields;
    if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
      for (const [name, message] of Object.entries(fields)) {
        if (typeof message !== 'string' || !message) continue;

        if (name === 'username') fieldErrors.username = message;
        else fieldErrors.form = message;
      }
    }

    if (Object.keys(fieldErrors).length === 0) {
      fieldErrors.form = 'Please check the username and try again.';
    }
    return fieldErrors;
  }

  const message = USERNAME_UPDATE_ERROR_MESSAGES[error?.code]
    ?? 'Your username could not be updated. Please try again.';

  if (error?.code === 'USERNAME_TAKEN'
    || error?.code === 'USERNAME_UNCHANGED'
    || error?.code === 'USERNAME_NOT_SET') {
    fieldErrors.username = message;
  } else {
    fieldErrors.form = message;
  }

  return fieldErrors;
}

function readNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Extracts the server-returned eligibility details from a rejected change.
 *
 * Nothing is computed or inferred locally: the cooldown and match information
 * shown to the player comes directly from the backend response.
 */
export function getUsernameChangeEligibility(error) {
  if (error?.code !== 'USERNAME_CHANGE_NOT_ELIGIBLE') return null;

  const details = error.details && typeof error.details === 'object' && !Array.isArray(error.details)
    ? error.details
    : {};

  const reason = details.reason === 'cooldown' || details.reason === 'matches'
    ? details.reason
    : 'unknown';

  return {
    reason,
    eligibleAt: typeof details.eligibleAt === 'string' ? details.eligibleAt : null,
    daysRemaining: readNonNegativeInteger(details.daysRemaining),
    matchesRemaining: readNonNegativeInteger(details.matchesRemaining),
    matchesSinceChange: readNonNegativeInteger(details.matchesSinceChange),
  };
}

/** Player-safe copy for a failed advisory availability request. */
export function getUsernameAvailabilityErrorMessage(error) {
  if (error?.code === 'VALIDATION_ERROR') {
    const message = error.details?.fields?.username;
    return typeof message === 'string' && message
      ? message
      : 'Enter a valid username to check availability.';
  }

  return AVAILABILITY_ERROR_MESSAGES[error?.code]
    ?? 'Availability could not be checked. Please try again.';
}
