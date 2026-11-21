import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearCachedPlayerProfile,
  PLAYER_ACCOUNT_LINK_KEY,
  PLAYER_PROFILE_STORAGE_KEY,
  isPlayerProfileAccountLinked,
  saveRegisteredPlayerProfile,
} from './playerProfileStorage.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
const SERVER_PLAYER = {
  playerId: `UMO-${'A'.repeat(32)}`,
  displayName: 'Alice',
  username: 'alice_01',
  avatarId: AVATAR_ID,
  createdAt: '2026-06-01T12:00:00.000Z',
};

function installStorage(initial = {}) {
  const previous = globalThis.localStorage;
  const values = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => {
      values.set(key, String(value));
    },
    removeItem: key => {
      values.delete(key);
    },
  };

  return {
    values,
    restore() {
      if (previous === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = previous;
    },
  };
}

test('caches the server-generated player ID and returned profile fields', () => {
  const storage = installStorage();

  try {
    const result = saveRegisteredPlayerProfile(SERVER_PLAYER);

    assert.equal(result.success, true);
    assert.equal(result.profile.playerId, SERVER_PLAYER.playerId);
    assert.deepEqual(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)),
      SERVER_PLAYER,
    );
    assert.equal(storage.values.get(PLAYER_ACCOUNT_LINK_KEY), 'true');
    assert.equal(isPlayerProfileAccountLinked(), true);
  } finally {
    storage.restore();
  }
});

test('caching a registered profile preserves unrelated storage', () => {
  const storage = installStorage({ umo_unrelated_setting: 'keep-me' });

  try {
    saveRegisteredPlayerProfile(SERVER_PLAYER);

    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
  } finally {
    storage.restore();
  }
});

test('an existing local profile is backed up before the registered profile is cached', () => {
  const legacyRaw = JSON.stringify({
    playerId: `UMO-${'B'.repeat(32)}`,
    displayName: 'Legacy Alice',
    username: 'legacy_alice',
    avatarId: AVATAR_ID,
    createdAt: '2025-01-01T00:00:00.000Z',
  });
  const storage = installStorage({ [PLAYER_PROFILE_STORAGE_KEY]: legacyRaw });

  try {
    const result = saveRegisteredPlayerProfile(SERVER_PLAYER);

    assert.equal(result.success, true);
    const backup = JSON.parse(storage.values.get(`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`));
    assert.equal(backup.data, legacyRaw);
    assert.equal(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)).playerId,
      SERVER_PLAYER.playerId,
    );
  } finally {
    storage.restore();
  }
});

test('clearing the cached profile preserves unrelated storage', () => {
  const storage = installStorage({
    [PLAYER_PROFILE_STORAGE_KEY]: JSON.stringify(SERVER_PLAYER),
    [`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`]: JSON.stringify({ data: 'legacy' }),
    [PLAYER_ACCOUNT_LINK_KEY]: 'true',
    umo_user_dob_v1: '1999-04-12',
    umo_unrelated_setting: 'keep-me',
  });

  try {
    assert.equal(clearCachedPlayerProfile(), true);
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
    assert.equal(storage.values.has(`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`), false);
    assert.equal(storage.values.has(PLAYER_ACCOUNT_LINK_KEY), false);
    assert.equal(storage.values.get('umo_user_dob_v1'), '1999-04-12');
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
    assert.equal(isPlayerProfileAccountLinked(), false);
  } finally {
    storage.restore();
  }
});

test('an invalid server profile is not cached', () => {
  const storage = installStorage();

  try {
    const result = saveRegisteredPlayerProfile({
      ...SERVER_PLAYER,
      playerId: 'UMO-not-a-server-player-id',
    });

    assert.equal(result.success, false);
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
  } finally {
    storage.restore();
  }
});
