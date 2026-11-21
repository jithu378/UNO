import { PROFILE_AVATARS } from '../data/profileAvatars.js';

export const PLAYER_PROFILE_STORAGE_KEY = 'umo_player_profile_v1';
export const PLAYER_ACCOUNT_LINK_KEY = 'umo_player_account_linked_v1';
export const MAX_DISPLAY_NAME_LENGTH = 20;
export const MIN_DISPLAY_NAME_LENGTH = 2;
export const MAX_USERNAME_LENGTH = 16;
export const MIN_USERNAME_LENGTH = 3;

const PLAYER_ID_PATTERN = /^UMO-[A-F0-9]{16}(?:[A-F0-9]{16})?$/;
const USERNAME_PATTERN = /^[a-z0-9_]+$/;
const PENDING_USERNAME_STATUS = 'pending';
const UNREADABLE_PROFILE_STORAGE_KEY = `${PLAYER_PROFILE_STORAGE_KEY}_unreadable`;
const AVATAR_IDS = new Set(PROFILE_AVATARS.map(avatar => avatar.id));

function normalizeDisplayName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normalizePlayerId(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

export function generatePlayerId() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') {
    return `UMO-${cryptoApi.randomUUID().replace(/-/g, '').toUpperCase()}`;
  }
  if (typeof cryptoApi?.getRandomValues !== 'function') return null;

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  const suffix = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `UMO-${suffix}`;
}

export function validateDisplayName(value) {
  const displayName = normalizeDisplayName(value);
  const length = Array.from(displayName).length;
  if (!displayName) return { valid: false, displayName, error: 'Enter a display name to continue.' };
  if (length < MIN_DISPLAY_NAME_LENGTH) return { valid: false, displayName, error: `Use at least ${MIN_DISPLAY_NAME_LENGTH} characters.` };
  if (length > MAX_DISPLAY_NAME_LENGTH) return { valid: false, displayName, error: `Use ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.` };
  return { valid: true, displayName };
}

export function validateUsername(value) {
  const username = normalizeUsername(value);
  const length = Array.from(username).length;
  if (!username) return { valid: false, username, error: 'Enter a username to continue.' };
  if (length < MIN_USERNAME_LENGTH || length > MAX_USERNAME_LENGTH) {
    return { valid: false, username, error: `Use ${MIN_USERNAME_LENGTH} to ${MAX_USERNAME_LENGTH} characters.` };
  }
  if (!USERNAME_PATTERN.test(username)) return { valid: false, username, error: 'Use only letters, numbers, and underscores.' };
  return { valid: true, username };
}

function isValidStoredDisplayName(value) {
  if (typeof value !== 'string' || value !== normalizeDisplayName(value)) return false;
  const length = Array.from(value).length;
  return length >= 1 && length <= MAX_DISPLAY_NAME_LENGTH;
}

function resolveAvatarId(value, depth = 0) {
  if (depth > 2 || value === null || value === undefined) return null;

  if (typeof value === 'string') {
    const candidate = value.trim();
    if (!candidate) return null;
    if (AVATAR_IDS.has(candidate)) return candidate;

    const avatar = PROFILE_AVATARS.find(item => (
      item.src === candidate ||
      candidate.endsWith(item.src) ||
      item.src.endsWith(`/${candidate}`)
    ));
    if (avatar) return avatar.id;

    if (/^\d+$/.test(candidate)) {
      const index = Number(candidate);
      return PROFILE_AVATARS[index]?.id ?? null;
    }

    return null;
  }

  if (typeof value === 'number' && Number.isInteger(value)) {
    return PROFILE_AVATARS[value]?.id ?? null;
  }

  if (typeof value === 'object' && !Array.isArray(value)) {
    return resolveAvatarId(value.avatarId ?? value.avatar ?? value.id ?? value.src ?? value.url, depth + 1);
  }

  return null;
}

function normalizeCreatedAt(value) {
  let time;
  if (typeof value === 'string') {
    time = new Date(value).getTime();
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    time = value;
  } else {
    return null;
  }

  if (!Number.isFinite(time)) return null;
  try {
    return new Date(time).toISOString();
  } catch {
    return null;
  }
}

function getStoredDisplayName(profile) {
  for (const candidate of [profile.displayName, profile.nickname]) {
    const displayName = normalizeDisplayName(candidate);
    if (isValidStoredDisplayName(displayName)) return displayName;
  }
  return null;
}

function getStoredUsername(profile) {
  if (typeof profile.username !== 'string') {
    return { username: '', usernameStatus: PENDING_USERNAME_STATUS };
  }

  const username = normalizeUsername(profile.username);
  if (!username || !validateUsername(username).valid) {
    return { username: '', usernameStatus: PENDING_USERNAME_STATUS };
  }

  return { username };
}

function normalizeStoredProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return null;

  const playerId = normalizePlayerId(profile.playerId);
  if (!PLAYER_ID_PATTERN.test(playerId)) return null;

  const avatarId = [profile.avatarId, profile.avatar, profile.avatarUrl, profile.avatarURL]
    .map(value => resolveAvatarId(value))
    .find(Boolean) ?? null;
  if (!avatarId) return null;

  const displayName = getStoredDisplayName(profile);
  if (!displayName) return null;

  const createdAt = normalizeCreatedAt(profile.createdAt);
  if (!createdAt) return null;

  const { username, usernameStatus } = getStoredUsername(profile);
  const normalizedProfile = {
    playerId,
    displayName,
    username,
    avatarId,
    createdAt,
  };
  if (usernameStatus) normalizedProfile.usernameStatus = usernameStatus;

  return isValidPlayerProfile(normalizedProfile) ? normalizedProfile : null;
}

export function isValidPlayerProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
  if (typeof profile.playerId !== 'string' || !PLAYER_ID_PATTERN.test(profile.playerId)) return false;
  if (!isValidStoredDisplayName(profile.displayName)) return false;

  const usernameValidation = validateUsername(profile.username);
  const hasPendingUsername = profile.username === '' && profile.usernameStatus === PENDING_USERNAME_STATUS;
  if (!usernameValidation.valid && !hasPendingUsername) return false;
  if (profile.usernameStatus !== undefined && profile.usernameStatus !== PENDING_USERNAME_STATUS) return false;
  if (hasPendingUsername && profile.username !== '') return false;

  if (typeof profile.avatarId !== 'string' || !AVATAR_IDS.has(profile.avatarId)) return false;
  if (typeof profile.createdAt !== 'string') return false;
  const createdAt = new Date(profile.createdAt);
  return Number.isFinite(createdAt.getTime()) && createdAt.toISOString() === profile.createdAt;
}

function readStoredProfileRaw() {
  try {
    return globalThis.localStorage?.getItem(PLAYER_PROFILE_STORAGE_KEY) ?? null;
  } catch (error) {
    console.error('Unable to read the saved UMO player profile.', error);
    return null;
  }
}

function preserveUnreadableProfile(rawProfile) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(
      UNREADABLE_PROFILE_STORAGE_KEY,
      JSON.stringify({
        backedUpAt: new Date().toISOString(),
        data: rawProfile,
      })
    );
    return true;
  } catch (error) {
    console.error('Unable to preserve the previous UMO player profile data.', error);
    return false;
  }
}

function persistPlayerProfile(profile) {
  try {
    const storage = globalThis.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    storage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch (error) {
    console.error('Unable to save the UMO player profile.', error);
    return { success: false, error: 'Your profile could not be saved on this device. Check your browser storage and try again.' };
  }
  return { success: true, profile };
}

/**
 * Marks the cached profile as belonging to a server account.
 *
 * A legacy profile (created before accounts existed) stays unmarked so startup
 * can migrate it once. A confirmed server profile is marked so that an expired
 * session returns the player to onboarding instead of silently registering a
 * second account from the cache.
 */
function markProfileAccountLinked() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.setItem(PLAYER_ACCOUNT_LINK_KEY, 'true');
    return true;
  } catch (error) {
    console.error('Unable to mark the saved UMO player account.', error);
    return false;
  }
}

function clearProfileAccountLink() {
  try {
    globalThis.localStorage?.removeItem(PLAYER_ACCOUNT_LINK_KEY);
    return true;
  } catch (error) {
    console.error('Unable to clear the saved UMO player account marker.', error);
    return false;
  }
}

export function isPlayerProfileAccountLinked() {
  try {
    return globalThis.localStorage?.getItem(PLAYER_ACCOUNT_LINK_KEY) === 'true';
  } catch (error) {
    console.error('Unable to read the saved UMO player account state.', error);
    return false;
  }
}

/**
 * Removes only the profile data owned by this application.
 *
 * Date of birth, preferences and any other unrelated local storage entries are
 * deliberately preserved.
 */
export function clearCachedPlayerProfile() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    storage.removeItem(PLAYER_PROFILE_STORAGE_KEY);
    storage.removeItem(UNREADABLE_PROFILE_STORAGE_KEY);
    storage.removeItem(PLAYER_ACCOUNT_LINK_KEY);
    return true;
  } catch (error) {
    console.error('Unable to clear the saved UMO player profile.', error);
    return false;
  }
}

export function getPlayerProfile() {
  const raw = readStoredProfileRaw();
  if (!raw) return null;

  let storedProfile;
  try {
    storedProfile = JSON.parse(raw);
  } catch (error) {
    console.warn('The saved UMO player profile could not be parsed.', error);
    return null;
  }

  let profile;
  try {
    profile = normalizeStoredProfile(storedProfile);
  } catch (error) {
    console.error('Unable to migrate the saved UMO player profile.', error);
    return null;
  }
  if (!profile) return null;

  try {
    if (JSON.stringify(profile) !== raw) persistPlayerProfile(profile);
  } catch (error) {
    console.error('Unable to migrate the saved UMO player profile.', error);
  }

  return profile;
}

export function createPlayerProfile({ displayName, username, avatarId }) {
  try {
    if (getPlayerProfile()) return { success: false, error: 'A player profile already exists on this device.' };

    const displayNameValidation = validateDisplayName(displayName);
    if (!displayNameValidation.valid) return { success: false, error: displayNameValidation.error };

    const usernameValidation = validateUsername(username);
    if (!usernameValidation.valid) return { success: false, error: usernameValidation.error };

    const playerId = generatePlayerId();
    if (!playerId) return { success: false, error: 'A secure Player ID could not be generated. Please reload and try again.' };

    const profile = {
      playerId,
      displayName: displayNameValidation.displayName,
      username: usernameValidation.username,
      avatarId,
      createdAt: new Date().toISOString(),
    };
    if (!isValidPlayerProfile(profile)) return { success: false, error: 'Please complete the profile with valid details and an avatar.' };

    const unreadableProfile = readStoredProfileRaw();
    if (unreadableProfile && !preserveUnreadableProfile(unreadableProfile)) {
      return { success: false, error: 'The existing profile data could not be preserved. Please free up browser storage and try again.' };
    }

    const persisted = persistPlayerProfile(profile);
    if (persisted.success) clearProfileAccountLink();
    return persisted;
  } catch (error) {
    console.error('Unable to create the UMO player profile.', error);
    return { success: false, error: 'Your profile could not be created on this device. Please try again.' };
  }
}

/**
 * Caches a profile returned by the registration API. The server-generated
 * player ID is authoritative; this function never creates one locally.
 */
export function saveRegisteredPlayerProfile({ playerId, displayName, username, avatarId, createdAt }) {
  try {
    const normalizedUsername = normalizeUsername(username);
    const profile = {
      playerId: normalizePlayerId(playerId),
      displayName: normalizeDisplayName(displayName),
      username: normalizedUsername,
      avatarId: resolveAvatarId(avatarId) ?? '',
      createdAt: normalizeCreatedAt(createdAt) ?? '',
    };
    if (!normalizedUsername) profile.usernameStatus = PENDING_USERNAME_STATUS;

    if (!isValidPlayerProfile(profile)) {
      return { success: false, error: 'The server returned an incomplete player profile. Please try again.' };
    }

    const unreadableProfile = readStoredProfileRaw();
    if (unreadableProfile && !preserveUnreadableProfile(unreadableProfile)) {
      return { success: false, error: 'The existing profile data could not be preserved. Please free up browser storage and try again.' };
    }

    const persisted = persistPlayerProfile(profile);
    if (persisted.success) markProfileAccountLinked();
    return persisted;
  } catch (error) {
    console.error('Unable to save the registered UMO player profile.', error);
    return { success: false, error: 'Your profile could not be saved on this device. Check your browser storage and try again.' };
  }
}

export function savePlayerProfile({ displayName, avatarId }) {
  try {
    const existingProfile = getPlayerProfile();
    if (!existingProfile) return { success: false, error: 'Your saved profile could not be loaded. Please create a profile again.' };

    const displayNameValidation = validateDisplayName(displayName);
    if (!displayNameValidation.valid) return { success: false, error: displayNameValidation.error };

    const profile = {
      ...existingProfile,
      displayName: displayNameValidation.displayName,
      avatarId,
    };
    if (!isValidPlayerProfile(profile)) return { success: false, error: 'Please enter a valid display name and select an avatar.' };

    return persistPlayerProfile(profile);
  } catch (error) {
    console.error('Unable to save the UMO player profile.', error);
    return { success: false, error: 'Your profile could not be saved on this device. Please try again.' };
  }
}

/**
 * Caches a profile that the server has already confirmed.
 *
 * The server remains authoritative, so a local storage failure is reported but
 * never replaces or invalidates the confirmed server representation.
 */
export function cacheServerPlayerProfile(profile, saveProfile = saveRegisteredPlayerProfile) {
  const cached = saveProfile(profile);
  if (!cached?.success) {
    console.error('Unable to cache the updated UMO player profile.', cached?.error);
    return profile;
  }
  return cached.profile;
}
