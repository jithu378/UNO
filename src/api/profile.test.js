import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import {
  getProfileUpdateErrors,
  savePlayerProfileChanges,
} from './profile.js';
import { PLAYER_PROFILE_STORAGE_KEY } from '../utils/playerProfileStorage.js';
import { validateProfileDraft } from '../utils/profileEditing.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
const NEW_AVATAR_ID = '69c5b05a-e505-456a-be23-65c59204a29a.png';
const PLAYER_ID = `UMO-${'A'.repeat(32)}`;
const CREATED_AT = '2026-06-01T12:00:00.000Z';

const OLD_PROFILE = {
  playerId: PLAYER_ID,
  displayName: 'Alice',
  username: 'alice_01',
  avatarId: AVATAR_ID,
  createdAt: CREATED_AT,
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

function createClient({ response, error } = {}) {
  const calls = { patch: [] };
  const client = {
    async patch(...args) {
      calls.patch.push(args);
      if (error) throw error;
      return response ?? {
        data: OLD_PROFILE,
        meta: { requestId: 'req-profile' },
      };
    },
  };

  return { client, calls };
}

test('a successful profile update caches the confirmed server profile', async () => {
  const storage = installStorage({
    [PLAYER_PROFILE_STORAGE_KEY]: JSON.stringify(OLD_PROFILE),
    umo_unrelated_setting: 'keep-me',
  });
  const updated = {
    ...OLD_PROFILE,
    displayName: 'New Name',
    avatarId: NEW_AVATAR_ID,
  };
  const { client, calls } = createClient({
    response: { data: updated, meta: { requestId: 'req-profile' } },
  });

  try {
    const profile = await savePlayerProfileChanges({
      displayName: 'New Name',
      avatarId: NEW_AVATAR_ID,
      playerId: `UMO-${'B'.repeat(32)}`,
      createdAt: '1999-01-01T00:00:00.000Z',
      client,
    });

    assert.deepEqual(profile, updated);
    assert.deepEqual(calls.patch, [[
      '/players/me',
      { displayName: 'New Name', avatarId: NEW_AVATAR_ID },
    ]]);
    assert.deepEqual(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)),
      updated,
    );
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
  } finally {
    storage.restore();
  }
});

test('a failed profile update preserves the existing cache exactly', async () => {
  const rawProfile = JSON.stringify(OLD_PROFILE);
  const storage = installStorage({
    [PLAYER_PROFILE_STORAGE_KEY]: rawProfile,
    umo_unrelated_setting: 'keep-me',
  });
  const error = new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'The UMO server could not be reached.',
  });
  const { client } = createClient({ error });

  try {
    await assert.rejects(
      savePlayerProfileChanges({
        displayName: 'New Name',
        avatarId: NEW_AVATAR_ID,
        client,
      }),
      received => received === error,
    );

    assert.equal(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), rawProfile);
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
    assert.equal(storage.values.has(`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`), false);
  } finally {
    storage.restore();
  }
});

test('an avatar-only update sends and caches the new avatar', async () => {
  const storage = installStorage();
  const updated = { ...OLD_PROFILE, avatarId: NEW_AVATAR_ID };
  const { client, calls } = createClient({
    response: { data: updated, meta: { requestId: 'req-avatar' } },
  });

  try {
    const profile = await savePlayerProfileChanges({
      avatarId: NEW_AVATAR_ID,
      client,
    });

    assert.equal(profile.avatarId, NEW_AVATAR_ID);
    assert.deepEqual(calls.patch, [[
      '/players/me',
      { avatarId: NEW_AVATAR_ID },
    ]]);
    assert.equal(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)).avatarId,
      NEW_AVATAR_ID,
    );
  } finally {
    storage.restore();
  }
});

test('display name validation trims, normalizes, and rejects invalid lengths', () => {
  assert.deepEqual(
    validateProfileDraft({ displayName: '  Alice   Smith ', avatarId: AVATAR_ID }),
    {
      valid: true,
      values: { displayName: 'Alice Smith', avatarId: AVATAR_ID },
    },
  );

  for (const displayName of ['', '   ', 'A', 'A'.repeat(21), null]) {
    const result = validateProfileDraft({ displayName, avatarId: AVATAR_ID });
    assert.equal(result.valid, false);
    assert.equal(typeof result.errors.displayName, 'string');
  }

  const invalidAvatar = validateProfileDraft({
    displayName: 'Alice',
    avatarId: 'not-an-approved-avatar.png',
  });
  assert.equal(invalidAvatar.valid, false);
  assert.equal(typeof invalidAvatar.errors.avatar, 'string');
});

test('backend profile validation errors map to form fields', () => {
  const error = new ApiError({
    status: 400,
    code: 'VALIDATION_ERROR',
    message: 'The request contains invalid data.',
    details: {
      fields: {
        displayName: 'Display name must be between 2 and 20 characters.',
        avatarId: 'Choose a valid avatar.',
        body: 'Provide displayName or avatarId to update.',
      },
    },
  });

  assert.deepEqual(getProfileUpdateErrors(error), {
    displayName: 'Display name must be between 2 and 20 characters.',
    avatar: 'Choose a valid avatar.',
    form: 'Provide displayName or avatarId to update.',
  });
});

test('an invalid server profile response is rejected without touching the cache', async () => {
  const rawProfile = JSON.stringify(OLD_PROFILE);
  const cases = [
    { ...OLD_PROFILE, playerId: 'UMO-not-a-server-player-id' },
    { ...OLD_PROFILE, createdAt: undefined },
    { ...OLD_PROFILE, displayName: undefined },
  ];

  for (const data of cases) {
    const storage = installStorage({ [PLAYER_PROFILE_STORAGE_KEY]: rawProfile });
    const { client } = createClient({ response: { data, meta: { requestId: 'req-invalid' } } });

    try {
      await assert.rejects(
        savePlayerProfileChanges({
          displayName: 'New Name',
          avatarId: NEW_AVATAR_ID,
          client,
        }),
        { code: 'INVALID_RESPONSE' },
      );

      assert.equal(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), rawProfile);
    } finally {
      storage.restore();
    }
  }
});

test('concurrent profile submissions share one request', async () => {
  const storage = installStorage();
  let resolvePatch;
  const pendingResponse = new Promise((resolve) => {
    resolvePatch = resolve;
  });
  const { client, calls } = createClient({ response: pendingResponse });
  const options = {
    displayName: 'New Name',
    avatarId: NEW_AVATAR_ID,
    client,
  };

  try {
    const first = savePlayerProfileChanges(options);
    const second = savePlayerProfileChanges(options);

    assert.equal(first, second);
    assert.equal(calls.patch.length, 1);

    resolvePatch({ data: { ...OLD_PROFILE, displayName: 'New Name' }, meta: { requestId: 'req-concurrent' } });
    const [firstResult, secondResult] = await Promise.all([first, second]);

    assert.deepEqual(firstResult, secondResult);
    assert.equal(calls.patch.length, 1);
    assert.equal(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)).displayName,
      'New Name',
    );
  } finally {
    storage.restore();
  }
});
