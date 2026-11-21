import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { validateDateOfBirth } from '../utils/dob.js';

/** Player IDs are backend-generated: `UMO-` + 32 uppercase hex characters. */
export const PLAYER_ID_PATTERN = /^UMO-[A-F0-9]{32}$/;

export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 16;
export const USERNAME_PATTERN = /^[a-z0-9_]+$/;

export const MIN_DISPLAY_NAME_LENGTH = 2;
export const MAX_DISPLAY_NAME_LENGTH = 20;

/** MongoDB's duplicate-key error code, used to surface unique violations. */
export const DUPLICATE_KEY_ERROR_CODE = 11000;

/** Fields protected by a unique index, for service-layer error mapping. */
export const PLAYER_UNIQUE_FIELDS = Object.freeze({
  PLAYER_ID: 'playerId',
  USERNAME: 'username',
});

/**
 * Approved avatar IDs.
 *
 * Must stay identical to the IDs in `src/data/profileAvatars.js`
 * (`PROFILE_AVATARS.map(avatar => avatar.id)`). The list is intentionally
 * duplicated here so the server can be deployed without the frontend source;
 * `tests/player.model.test.js` fails if the two lists ever drift apart.
 */
export const PLAYER_AVATAR_IDS = Object.freeze([
  '639ce48f-1b48-4a00-9cf4-2835497f54d3.png',
  '69c5b05a-e505-456a-be23-65c59204a29a.png',
  '7393e21d-573e-4044-a49b-4aa02cefc592.png',
  '7eb23475-1781-443d-b2c7-4e7fe36a1fe5.png',
  '852d0c7c-ab66-4435-a30c-dd1474c9b183.png',
  '9d37a64e-0b18-4734-bbb4-3eba3645cf7f.png',
  'a95722bd-9b2e-4b53-a6a4-cd512c46f60f.png',
  'bee45d6b-f719-4cc2-b521-9f0933fe0efc.png',
  'c45a1af2-abb6-4807-aae1-33e532375d0c.png',
  'd93720b9-a853-4457-8cef-0403caf244b1.png',
  'e16d7630-e6b2-4119-a484-af5e3be58e3d.png',
  'e961445e-2798-4042-8db5-50deab7a49ae.png',
]);

/** Generates a new Player ID. Identity is never taken from client input. */
export function generatePlayerId() {
  return `UMO-${randomUUID().replace(/-/g, '').toUpperCase()}`;
}

/**
 * Normalizes a username to its stored form: trimmed, lowercased, and absent
 * when blank. Blank values must not occupy the unique username index.
 */
function normalizeUsername(value) {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  return normalized === '' ? undefined : normalized;
}

/** Collapses repeated whitespace so stored display names match the UI. */
function normalizeDisplayName(value) {
  if (typeof value !== 'string') return value;
  return value.trim().replace(/\s+/g, ' ');
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function isDisplayNameLength(value) {
  const length = Array.from(value).length;
  return length >= MIN_DISPLAY_NAME_LENGTH && length <= MAX_DISPLAY_NAME_LENGTH;
}

/**
 * Date of birth is optional so accounts created before DOB was account data
 * remain valid. When present it must be a real, non-future `YYYY-MM-DD` date.
 */
function isDateOfBirth(value) {
  if (value === null || value === undefined) return true;
  return validateDateOfBirth(value).valid;
}

const playerSchema = new mongoose.Schema(
  {
    // Backend-generated and immutable. Use Player.createAccount() so a
    // client-supplied playerId can never become an account's identity.
    playerId: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
      default: generatePlayerId,
      match: [PLAYER_ID_PATTERN, 'playerId must be UMO- followed by 32 uppercase hexadecimal characters.'],
    },
    // Optional while an account is pending username registration. The setter
    // removes blank values, so they never occupy the unique username index.
    username: {
      type: String,
      set: normalizeUsername,
      minlength: [MIN_USERNAME_LENGTH, `Username must be at least ${MIN_USERNAME_LENGTH} characters.`],
      maxlength: [MAX_USERNAME_LENGTH, `Username must be at most ${MAX_USERNAME_LENGTH} characters.`],
      match: [USERNAME_PATTERN, 'Username may contain only lowercase letters, numbers, and underscores.'],
    },
    displayName: {
      type: String,
      required: true,
      set: normalizeDisplayName,
      validate: {
        validator: isDisplayNameLength,
        message: `Display name must be between ${MIN_DISPLAY_NAME_LENGTH} and ${MAX_DISPLAY_NAME_LENGTH} characters.`,
      },
    },
    avatarId: {
      type: String,
      required: true,
      enum: {
        values: PLAYER_AVATAR_IDS,
        message: 'avatarId must match an approved UMO avatar.',
      },
    },
    // Stored as a date-only string so timezones cannot shift the birthday.
    // Registration requires it, but the schema stays optional so accounts
    // created before this field existed remain valid and are never assigned a
    // fabricated date.
    dob: {
      type: String,
      default: null,
      // Excluded from every query unless explicitly selected. Only the
      // authenticated account lookup requests it.
      select: false,
      validate: {
        validator: isDateOfBirth,
        message: 'dob must be a real date in YYYY-MM-DD format and cannot be in the future.',
      },
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },

    // Username policy state. Initial registration does not increment the
    // count; only successful explicit changes do (enforced in a later phase).
    usernameChangeCount: {
      type: Number,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: 'usernameChangeCount must be a non-negative integer.',
      },
    },
    usernameChangedAt: {
      type: Date,
      default: null,
    },

    // Server-verified match totals. Only trusted match-completion logic may
    // update these; client submissions must never write them.
    matchesCompleted: {
      type: Number,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: 'matchesCompleted must be a non-negative integer.',
      },
    },
    matchesAtChange: {
      type: Number,
      default: 0,
      validate: {
        validator: isNonNegativeInteger,
        message: 'matchesAtChange must be a non-negative integer.',
      },
    },
  },
  { collection: 'players' },
);

/**
 * Case-insensitive unique usernames.
 *
 * - `collation` with strength 2 compares `Alice`, `ALICE`, and `alice` as equal.
 * - The partial filter excludes documents without a username, so pending
 *   accounts can coexist; the schema setter also removes empty strings.
 */
playerSchema.index(
  { username: 1 },
  {
    name: 'username_unique_case_insensitive',
    unique: true,
    collation: { locale: 'en', strength: 2 },
    partialFilterExpression: { username: { $type: 'string' } },
  },
);

/**
 * Creates an unsaved account from an explicit allowlist of client fields.
 * A client-supplied playerId is ignored by design.
 */
playerSchema.statics.createAccount = function createAccount({ displayName, avatarId, username, dob } = {}) {
  return new this({ displayName, avatarId, username, dob });
};

/**
 * Identifies MongoDB duplicate-key failures for a specific unique field so
 * service layers can map them to stable API errors. When the driver omits key
 * metadata, any duplicate-key error matches the requested field.
 */
export function isDuplicateKeyError(error, field) {
  if (!error || error.code !== DUPLICATE_KEY_ERROR_CODE) return false;
  if (!field) return true;

  const keys = error.keyPattern ?? error.keyValue;
  if (!keys) return true;
  return Object.hasOwn(keys, field);
}

export const Player = mongoose.models.Player ?? mongoose.model('Player', playerSchema);
