/**
 * Player account registration.
 *
 * Registration always runs after session bootstrap so the backend can bind the
 * anonymous session to the newly created player. The client sends only the
 * allowlisted profile fields; player identity always comes from the server.
 */

import { API_ERROR_CODES, ApiError, apiClient } from './client.js';
import { ensureSession } from './session.js';
import { isDateOnlyString } from '../utils/dobValidation.js';

const PLAYER_ID_PATTERN = /^UMO-[A-F0-9]{32}$/;

const REGISTRATION_ERRORS = Object.freeze({
  USERNAME_TAKEN: {
    field: 'username',
    message: 'That username is already taken. Choose another one.',
  },
  ACCOUNT_ALREADY_EXISTS: {
    field: 'form',
    message: 'This browser session is already linked to a player account.',
  },
  ACCOUNT_REQUIRED: {
    field: 'form',
    message: 'Your browser session is not linked to a player account. Reload the app and try again.',
  },
  SESSION_REQUIRED: {
    field: 'form',
    message: 'Your game session is missing or has expired. Reload the app and try again.',
  },
  SESSION_INVALID: {
    field: 'form',
    message: 'Your game session is no longer valid. Reload the app and try again.',
  },
  SESSION_NOT_BINDABLE: {
    field: 'form',
    message: 'This session can no longer be linked to a new account. Reload the app and try again.',
  },
  NETWORK_ERROR: {
    field: 'form',
    message: 'The UMO server could not be reached. Check your connection and try again.',
  },
  REQUEST_TIMEOUT: {
    field: 'form',
    message: 'The server took too long to respond. Please try again.',
  },
  HTTP_ERROR: {
    field: 'form',
    message: 'The server could not create your profile. Please try again.',
  },
  INVALID_RESPONSE: {
    field: 'form',
    message: 'The server returned an unexpected response. Please try again.',
  },
});

let inFlightRegistration = null;

/** Validates and allowlists the server-returned player representation. */
export function toPlayerProfile({ data, meta } = {}) {
  const requestId = meta?.requestId ?? null;
  const hasValidUsername = data?.username === null
    || data?.username === undefined
    || typeof data.username === 'string';

  const hasValidDob = data?.dob === null
    || data?.dob === undefined
    || isDateOnlyString(data.dob);

  if (!data || typeof data !== 'object' || Array.isArray(data)
    || typeof data.playerId !== 'string' || !PLAYER_ID_PATTERN.test(data.playerId)
    || typeof data.displayName !== 'string'
    || typeof data.avatarId !== 'string'
    || typeof data.createdAt !== 'string'
    || !hasValidUsername
    || !hasValidDob) {
    throw new ApiError({
      code: API_ERROR_CODES.INVALID_RESPONSE,
      message: 'The server returned an unexpected player response.',
      requestId,
    });
  }

  const profile = {
    playerId: data.playerId,
    displayName: data.displayName,
    username: data.username ?? '',
    avatarId: data.avatarId,
    createdAt: data.createdAt,
  };

  // Only the authenticated account endpoint supplies DOB. It stays out of the
  // cached public profile shape and is handled by the DOB cache separately.
  if (typeof data.dob === 'string') profile.dob = data.dob;

  return profile;
}

/**
 * Registers the player account and returns the server-authored profile.
 *
 * Concurrent submissions share one in-flight request. The promise is cleared
 * when it settles so a failed registration can be retried.
 */
export function registerPlayer({
  displayName,
  username,
  avatarId,
  dob,
  client = apiClient,
  ensureSessionImpl = ensureSession,
} = {}) {
  if (inFlightRegistration) return inFlightRegistration;

  const payload = { displayName, username, avatarId };
  if (isDateOnlyString(dob)) payload.dob = dob;

  const request = (async () => {
    await ensureSessionImpl();
    const { data, meta } = await client.post('/players', payload);
    return toPlayerProfile({ data, meta });
  })().finally(() => {
    if (inFlightRegistration === request) inFlightRegistration = null;
  });

  inFlightRegistration = request;
  return request;
}

/**
 * Maps backend registration errors to the profile form's field keys. Backend
 * validation messages are already player-safe; unknown technical details are
 * replaced with stable UI copy.
 */
export function getRegistrationErrors(error) {
  const fieldErrors = {};

  if (error?.code === 'VALIDATION_ERROR') {
    const fields = error.details?.fields;
    if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
      for (const [name, message] of Object.entries(fields)) {
        if (typeof message !== 'string' || !message) continue;

        const field = name === 'avatarId' ? 'avatar' : name;
        if (field === 'displayName' || field === 'username' || field === 'avatar') {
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

  const mapped = REGISTRATION_ERRORS[error?.code];
  if (mapped) {
    fieldErrors[mapped.field] = mapped.message;
  } else {
    fieldErrors.form = 'Your profile could not be created. Please try again.';
  }

  return fieldErrors;
}
