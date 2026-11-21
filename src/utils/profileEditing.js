import { PROFILE_AVATARS } from '../data/profileAvatars.js';
import { validateDisplayName } from './playerProfileStorage.js';

const AVATAR_IDS = new Set(PROFILE_AVATARS.map(avatar => avatar.id));

/**
 * Validates the only two profile fields the server allows a player to edit.
 *
 * The returned `values` object is the explicit request allowlist, so a caller
 * can never forward `playerId`, `createdAt`, or any other server-owned field.
 */
export function validateProfileDraft({ displayName, avatarId } = {}) {
  const errors = {};
  const displayNameValidation = validateDisplayName(displayName);

  if (!displayNameValidation.valid) errors.displayName = displayNameValidation.error;
  if (typeof avatarId !== 'string' || !AVATAR_IDS.has(avatarId)) {
    errors.avatar = 'Choose an avatar to continue.';
  }

  if (Object.keys(errors).length > 0) return { valid: false, errors };

  return {
    valid: true,
    values: {
      displayName: displayNameValidation.displayName,
      avatarId,
    },
  };
}
