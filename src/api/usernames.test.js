import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import {
  checkUsernameAvailability,
  getUsernameAvailabilityErrorMessage,
  getUsernameChangeEligibility,
  getUsernameUpdateErrors,
  saveUsernameChange,
} from './usernames.js';
import { PLAYER_PROFILE_STORAGE_KEY } from '../utils/playerProfileStorage.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
const PLAYER_ID = `UMO-${'A'.repeat(32)}`;
const CREATED_AT = '2026-06-01T12:00:00.000Z';

const SERVER_PROFILE = {
  playerId: PLAYER_ID,
  displayName: 'Alice',
  username: 'old_name',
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

function createClient({ getResult, postResult, putResult, getError, postError, putError } = {}) {
  const calls = { get: [], post: [], put: [] };

  return {
    calls,
    client: {
      async get(...args) {
        calls.get.push(args);
        if (getError) throw getError;
        return getResult ?? {
          data: { username: 'alice_01', available: true },
          meta: { requestId: 'req-availability' },
        };
      },
      async post(...args) {
        calls.post.push(args);
        if (postError) throw postError;
        return postResult ?? {
          data: { ...SERVER_PROFILE, username: 'new_name' },
          meta: { requestId: 'req-username' },
        };
      },
      async put(...args) {
        calls.put.push(args);
        if (putError) throw putError;
        return putResult ?? {
          data: { ...SERVER_PROFILE, username: 'new_name' },
          meta: { requestId: 'req-username' },
        };
      },
    },
  };
}

test('username availability normalizes the username and validates the response', async () => {
  const { client, calls } = createClient({
    getResult: {
      data: { username: 'alice_01', available: false },
      meta: { requestId: 'req-availability' },
    },
  });

  const result = await checkUsernameAvailability(' Alice_01 ', { client });

  assert.deepEqual(result, { username: 'alice_01', available: false });
  assert.equal(calls.get.length, 1);
  assert.equal(calls.get[0][0], '/usernames/alice_01/availability');
});

test('invalid availability responses are rejected', async () => {
  for (const data of [
    { username: 'alice_01', available: 'yes' },
    { username: '', available: true },
    { available: true },
    null,
  ]) {
    const { client } = createClient({
      getResult: { data, meta: { requestId: 'req-invalid' } },
    });

    await assert.rejects(
      checkUsernameAvailability('alice_01', { client }),
      { code: 'INVALID_RESPONSE' },
    );
  }
});

test('availability failures use player-safe copy', () => {
  assert.equal(
    getUsernameAvailabilityErrorMessage(new ApiError({
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again later.',
    })),
    'Too many availability checks. Wait a moment and try again.',
  );

  assert.equal(
    getUsernameAvailabilityErrorMessage(new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'The request contains invalid data.',
      details: { fields: { username: 'Username must be a string.' } },
    })),
    'Username must be a string.',
  );

  const fallback = getUsernameAvailabilityErrorMessage(new ApiError({
    code: 'INTERNAL_ERROR',
    message: 'Mongo connection string leaked',
  }));
  assert.equal(fallback.includes('Mongo'), false);
});

test('the first username registration uses POST and caches the confirmed profile', async () => {
  const storage = installStorage({ umo_unrelated_setting: 'keep-me' });
  const updated = { ...SERVER_PROFILE, username: 'new_name' };
  const { client, calls } = createClient({
    postResult: { data: updated, meta: { requestId: 'req-first' } },
  });

  try {
    const profile = await saveUsernameChange({
      username: ' New_Name ',
      currentUsername: '',
      client,
      playerId: 'ignored-by-request',
      createdAt: '1999-01-01T00:00:00.000Z',
    });

    assert.deepEqual(profile, updated);
    assert.deepEqual(calls.post, [[
      '/players/me/username',
      { username: 'new_name' },
    ]]);
    assert.equal(calls.put.length, 0);
    assert.deepEqual(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)),
      updated,
    );
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
  } finally {
    storage.restore();
  }
});

test('a subsequent username change uses PUT and caches the confirmed profile', async () => {
  const storage = installStorage();
  const updated = { ...SERVER_PROFILE, username: 'new_name' };
  const { client, calls } = createClient({
    putResult: { data: updated, meta: { requestId: 'req-change' } },
  });

  try {
    const profile = await saveUsernameChange({
      username: 'new_name',
      currentUsername: 'old_name',
      client,
    });

    assert.deepEqual(profile, updated);
    assert.deepEqual(calls.put, [[
      '/players/me/username',
      { username: 'new_name' },
    ]]);
    assert.equal(calls.post.length, 0);
    assert.equal(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)).username,
      'new_name',
    );
  } finally {
    storage.restore();
  }
});

test('a duplicate username maps to the username field and preserves the cache', async () => {
  const existingProfile = { ...SERVER_PROFILE };
  const rawProfile = JSON.stringify(existingProfile);
  const storage = installStorage({ [PLAYER_PROFILE_STORAGE_KEY]: rawProfile });
  const error = new ApiError({
    status: 409,
    code: 'USERNAME_TAKEN',
    message: 'That username is already taken.',
  });
  const { client } = createClient({ putError: error });

  try {
    await assert.rejects(
      saveUsernameChange({
        username: 'taken_name',
        currentUsername: 'old_name',
        client,
      }),
      received => received === error,
    );

    assert.deepEqual(getUsernameUpdateErrors(error), {
      username: 'That username is already taken. Choose another one.',
    });
    assert.equal(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), rawProfile);
  } finally {
    storage.restore();
  }
});

test('username change eligibility rejection exposes only server-returned details', async () => {
  const rawProfile = JSON.stringify(SERVER_PROFILE);
  const storage = installStorage({ [PLAYER_PROFILE_STORAGE_KEY]: rawProfile });
  const error = new ApiError({
    status: 403,
    code: 'USERNAME_CHANGE_NOT_ELIGIBLE',
    message: 'This account is not yet eligible to change its username.',
    details: {
      reason: 'cooldown',
      eligibleAt: '2026-07-01T12:00:00.000Z',
      daysRemaining: 12,
    },
  });
  const { client } = createClient({ putError: error });

  try {
    await assert.rejects(
      saveUsernameChange({
        username: 'new_name',
        currentUsername: 'old_name',
        client,
      }),
      received => received === error,
    );

    assert.deepEqual(getUsernameChangeEligibility(error), {
      reason: 'cooldown',
      eligibleAt: '2026-07-01T12:00:00.000Z',
      daysRemaining: 12,
      matchesRemaining: null,
      matchesSinceChange: null,
    });
    assert.deepEqual(getUsernameUpdateErrors(error), {
      form: 'This account is not eligible to change its username yet.',
    });
    assert.equal(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), rawProfile);
  } finally {
    storage.restore();
  }
});

test('match eligibility details are passed through from the server', () => {
  const error = new ApiError({
    status: 403,
    code: 'USERNAME_CHANGE_NOT_ELIGIBLE',
    message: 'This account is not yet eligible to change its username.',
    details: {
      reason: 'matches',
      matchesSinceChange: 4,
      matchesRemaining: 6,
    },
  });

  assert.deepEqual(getUsernameChangeEligibility(error), {
    reason: 'matches',
    eligibleAt: null,
    daysRemaining: null,
    matchesRemaining: 6,
    matchesSinceChange: 4,
  });
});

test('an invalid username response is rejected without touching the cache', async () => {
  const rawProfile = JSON.stringify(SERVER_PROFILE);
  const storage = installStorage({ [PLAYER_PROFILE_STORAGE_KEY]: rawProfile });
  const { client } = createClient({
    putResult: {
      data: { ...SERVER_PROFILE, username: null, playerId: 'not-a-player-id' },
      meta: { requestId: 'req-invalid' },
    },
  });

  try {
    await assert.rejects(
      saveUsernameChange({
        username: 'new_name',
        currentUsername: 'old_name',
        client,
      }),
      { code: 'INVALID_RESPONSE' },
    );
    assert.equal(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), rawProfile);
  } finally {
    storage.restore();
  }
});

test('concurrent username submissions share one request', async () => {
  const storage = installStorage();
  let resolveChange;
  const pendingChange = new Promise((resolve) => {
    resolveChange = resolve;
  });
  const { client, calls } = createClient({ putResult: pendingChange });
  const options = {
    username: 'new_name',
    currentUsername: 'old_name',
    client,
  };

  try {
    const first = saveUsernameChange(options);
    const second = saveUsernameChange(options);

    assert.equal(first, second);
    assert.equal(calls.put.length, 1);

    resolveChange({ data: { ...SERVER_PROFILE, username: 'new_name' }, meta: { requestId: 'req-concurrent' } });
    const [firstResult, secondResult] = await Promise.all([first, second]);

    assert.deepEqual(firstResult, secondResult);
    assert.equal(calls.put.length, 1);
    assert.equal(
      JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)).username,
      'new_name',
    );
  } finally {
    storage.restore();
  }
});
