import { PROFILE_AVATARS } from '../data/profileAvatars.js';

export const PLAYER_PROFILE_STORAGE_KEY = 'umo_player_profile_v1';
export const MAX_NICKNAME_LENGTH = 16;

const PLAYER_ID_PATTERN = /^UMO-[A-F0-9]{16}$/;
const AVATAR_IDS = new Set(PROFILE_AVATARS.map(avatar => avatar.id));

export function generatePlayerId() {
  const bytes = new Uint8Array(8);

  try {
    globalThis.crypto?.getRandomValues(bytes);
  } catch {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  if (!globalThis.crypto?.getRandomValues) {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  const suffix = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `UMO-${suffix}`;
}

export function isValidPlayerProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
  if (typeof profile.playerId !== 'string' || !PLAYER_ID_PATTERN.test(profile.playerId)) return false;
  if (typeof profile.nickname !== 'string' || profile.nickname !== profile.nickname.trim()) return false;
  if (Array.from(profile.nickname).length < 1 || Array.from(profile.nickname).length > MAX_NICKNAME_LENGTH) {
    return false;
  }
  if (typeof profile.avatarId !== 'string' || !AVATAR_IDS.has(profile.avatarId)) return false;
  if (typeof profile.createdAt !== 'string') return false;

  const createdAt = new Date(profile.createdAt);
  return Number.isFinite(createdAt.getTime()) && createdAt.toISOString() === profile.createdAt;
}

export function validateProfileNickname(value) {
  const nickname = typeof value === 'string' ? value.trim() : '';
  const nicknameLength = Array.from(nickname).length;

  if (!nickname) {
    return { valid: false, nickname, error: 'Enter a nickname to continue.' };
  }

  if (nicknameLength > MAX_NICKNAME_LENGTH) {
    return { valid: false, nickname, error: `Use ${MAX_NICKNAME_LENGTH} characters or fewer.` };
  }

  return { valid: true, nickname };
}

export function getPlayerProfile() {
  let raw;

  try {
    raw = globalThis.localStorage?.getItem(PLAYER_PROFILE_STORAGE_KEY) ?? null;
  } catch (error) {
    console.error('Unable to read the saved UMO player profile.', error);
    return null;
  }

  if (!raw) return null;

  let profile;
  try {
    profile = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isValidPlayerProfile(profile)) return null;

  return {
    playerId: profile.playerId,
    nickname: profile.nickname,
    avatarId: profile.avatarId,
    createdAt: profile.createdAt,
  };
}

export function savePlayerProfile({ playerId, nickname, avatarId }) {
  const existingProfile = getPlayerProfile();
  const profile = {
    playerId: existingProfile?.playerId ?? playerId,
    nickname: typeof nickname === 'string' ? nickname.trim() : '',
    avatarId,
    createdAt: existingProfile?.createdAt ?? new Date().toISOString(),
  };

  if (!isValidPlayerProfile(profile)) {
    return {
      success: false,
      error: 'Please enter a valid nickname and select an avatar.',
    };
  }

  try {
    const storage = globalThis.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    storage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch (error) {
    console.error('Unable to save the UMO player profile.', error);
    return {
      success: false,
      error: 'Your profile could not be saved on this device. Check your browser storage and try again.',
    };
  }

  return { success: true, profile };
}
