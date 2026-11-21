import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_DISPLAY_NAME_LENGTH,
  MIN_USERNAME_LENGTH,
  PLAYER_AVATAR_IDS,
  USERNAME_PATTERN,
} from '../models/player.model.js';
import { AppError } from '../middleware/errors.js';
import { validateDateOfBirth } from './dob.js';

const CREATE_ACCOUNT_FIELDS = new Set(['displayName', 'avatarId', 'username', 'dob']);
const PROFILE_UPDATE_FIELDS = new Set(['displayName', 'avatarId']);
const USERNAME_FIELDS = new Set(['username']);

function validationError(fields) {
  return new AppError(
    400,
    'VALIDATION_ERROR',
    'The request contains invalid data.',
    { fields },
  );
}

function asObject(body) {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw validationError({ body: 'A JSON object is required.' });
  }
  return body;
}

/** Rejects any field the endpoint does not explicitly allow. */
function rejectUnknownFields(body, allowedFields) {
  const fields = {};

  for (const key of Object.keys(body)) {
    if (!allowedFields.has(key)) {
      fields[key] = 'This field cannot be set through this endpoint.';
    }
  }

  if (Object.keys(fields).length > 0) throw validationError(fields);
}

/** Normalizes usernames exactly like the Player model setter. */
export function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** Normalizes display names exactly like the Player model setter. */
export function normalizeDisplayName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function usernameProblem(username) {
  const length = Array.from(username).length;
  if (length < MIN_USERNAME_LENGTH || length > MAX_USERNAME_LENGTH) {
    return `Username must be between ${MIN_USERNAME_LENGTH} and ${MAX_USERNAME_LENGTH} characters.`;
  }
  if (!USERNAME_PATTERN.test(username)) {
    return 'Username may contain only letters, numbers, and underscores.';
  }
  return null;
}

function displayNameProblem(displayName) {
  const length = Array.from(displayName).length;
  if (length < MIN_DISPLAY_NAME_LENGTH || length > MAX_DISPLAY_NAME_LENGTH) {
    return `Display name must be between ${MIN_DISPLAY_NAME_LENGTH} and ${MAX_DISPLAY_NAME_LENGTH} characters.`;
  }
  return null;
}

function readUsername(value, errors, field = 'username') {
  if (typeof value !== 'string') {
    errors[field] = 'Username must be a string.';
    return undefined;
  }

  const username = normalizeUsername(value);
  if (!username) {
    errors[field] = 'Username is required.';
    return undefined;
  }

  const problem = usernameProblem(username);
  if (problem) {
    errors[field] = problem;
    return undefined;
  }

  return username;
}

function readDisplayName(value, errors) {
  if (typeof value !== 'string') {
    errors.displayName = 'Display name must be a string.';
    return undefined;
  }

  const displayName = normalizeDisplayName(value);
  if (!displayName) {
    errors.displayName = 'Display name is required.';
    return undefined;
  }

  const problem = displayNameProblem(displayName);
  if (problem) {
    errors.displayName = problem;
    return undefined;
  }

  return displayName;
}

function readAvatarId(value, errors) {
  if (typeof value !== 'string' || value.length === 0) {
    errors.avatarId = 'Avatar is required.';
    return undefined;
  }
  if (!PLAYER_AVATAR_IDS.includes(value)) {
    errors.avatarId = 'Choose a valid avatar.';
    return undefined;
  }
  return value;
}

/**
 * Reads a required date of birth. `now` is injectable for deterministic
 * timezone tests; production calls use the current server time.
 */
function readDateOfBirth(value, errors, { now } = {}) {
  const result = validateDateOfBirth(value, now ? { now } : {});
  if (!result.valid) {
    errors.dob = result.error;
    return undefined;
  }
  return result.value;
}

/**
 * Validates the account-creation payload. Only allowlisted fields are read, so
 * a client-supplied `playerId`, statistics, counters, or timestamps are rejected
 * rather than silently ignored.
 */
export function validateCreateAccountBody(body, { now } = {}) {
  const input = asObject(body);
  rejectUnknownFields(input, CREATE_ACCOUNT_FIELDS);

  const fields = {};
  const errors = {};

  const displayName = readDisplayName(input.displayName, errors);
  if (displayName !== undefined) fields.displayName = displayName;

  const avatarId = readAvatarId(input.avatarId, errors);
  if (avatarId !== undefined) fields.avatarId = avatarId;

  // Date of birth is required for every new account. The model keeps the field
  // optional so legacy documents with `dob: null` remain valid.
  if (!Object.hasOwn(input, 'dob') || input.dob === null || input.dob === undefined) {
    errors.dob = 'Date of birth is required.';
  } else {
    const dob = readDateOfBirth(input.dob, errors, { now });
    if (dob !== undefined) fields.dob = dob;
  }

  if (Object.hasOwn(input, 'username') && input.username !== null && input.username !== undefined) {
    if (typeof input.username !== 'string') {
      errors.username = 'Username must be a string.';
    } else {
      const username = normalizeUsername(input.username);
      // A blank optional username means "register later", matching the model.
      if (username) {
        const problem = usernameProblem(username);
        if (problem) errors.username = problem;
        else fields.username = username;
      }
    }
  }

  if (Object.keys(errors).length > 0) throw validationError(errors);
  return fields;
}

/** Validates a profile update; only displayName and avatarId are mutable here. */
export function validateProfileUpdateBody(body) {
  const input = asObject(body);
  rejectUnknownFields(input, PROFILE_UPDATE_FIELDS);

  const updates = {};
  const errors = {};
  let hasUpdate = false;

  if (Object.hasOwn(input, 'displayName')) {
    hasUpdate = true;
    const displayName = readDisplayName(input.displayName, errors);
    if (displayName !== undefined) updates.displayName = displayName;
  }

  if (Object.hasOwn(input, 'avatarId')) {
    hasUpdate = true;
    const avatarId = readAvatarId(input.avatarId, errors);
    if (avatarId !== undefined) updates.avatarId = avatarId;
  }

  if (!hasUpdate) errors.body = 'Provide displayName or avatarId to update.';
  if (Object.keys(errors).length > 0) throw validationError(errors);

  return updates;
}

/** Validates a `{ username }` body for registration and explicit changes. */
export function validateUsernameBody(body) {
  const input = asObject(body);
  rejectUnknownFields(input, USERNAME_FIELDS);

  const errors = {};
  if (!Object.hasOwn(input, 'username')) {
    errors.username = 'Username is required.';
    throw validationError(errors);
  }

  const username = readUsername(input.username, errors);
  if (Object.keys(errors).length > 0) throw validationError(errors);

  return username;
}

/** Validates a username path parameter (used by the availability endpoint). */
export function validateUsernameParam(value) {
  const errors = {};
  const username = readUsername(value, errors);
  if (Object.keys(errors).length > 0) throw validationError(errors);
  return username;
}
