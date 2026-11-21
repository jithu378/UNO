import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import { getLogoutErrorMessage, logoutCurrentDevice } from './logout.js';
import {
  PROFILE_RESTORATION_STATUS,
  restorePlayerProfile,
} from './profileRestoration.js';
import {
  getPlayerProfile,
  isPlayerProfileAccountLinked,
  PLAYER_ACCOUNT_LINK_KEY,
  PLAYER_PROFILE_STORAGE_KEY,
} from '../utils/playerProfileStorage.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
const SERVER_PROFILE = {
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

function createClient({ error, deleteImpl } = {}) {
  const calls = { delete: [] };
  const client = {
    async delete(...args) {
      calls.delete.push(args);
      if (deleteImpl) return deleteImpl(...args);
      if (error) throw error;
      return { data: null, meta: { requestId: 'req-logout' } };
    },
  };
  return { client, calls };
}

function installProfileStorage(extra = {}) {
  return installStorage({
    [PLAYER_PROFILE_STORAGE_KEY]: JSON.stringify(SERVER_PROFILE),
    [PLAYER_ACCOUNT_LINK_KEY]: 'true',
    umo_user_dob_v1: '1999-04-12',
    umo_unrelated_setting: 'keep-me',
    ...extra,
  });
}

test('a successful logout clears only the player profile data', async () => {
  const storage = installProfileStorage({
    [`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`]: JSON.stringify({ data: 'legacy' }),
  });
  const { client, calls } = createClient();

  try {
    const result = await logoutCurrentDevice({ client });

    assert.deepEqual(calls.delete, [['/sessions/current']]);
    assert.deepEqual(result, { cacheCleared: true });
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
    assert.equal(storage.values.has(`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`), false);
    assert.equal(storage.values.has(PLAYER_ACCOUNT_LINK_KEY), false);
    assert.equal(storage.values.get('umo_user_dob_v1'), '1999-04-12');
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
    assert.equal(getPlayerProfile(), null);
    assert.equal(isPlayerProfileAccountLinked(), false);
  } finally {
    storage.restore();
  }
});

test('a failed logout preserves the cached profile and authenticated state', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'The UMO server could not be reached.',
  });
  const { client } = createClient({ error });

  try {
    await assert.rejects(
      logoutCurrentDevice({ client }),
      received => received === error,
    );

    assert.deepEqual(JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)), SERVER_PROFILE);
    assert.equal(storage.values.get(PLAYER_ACCOUNT_LINK_KEY), 'true');
    assert.equal(storage.values.get('umo_user_dob_v1'), '1999-04-12');
    assert.notEqual(getPlayerProfile(), null);
  } finally {
    storage.restore();
  }
});

test('concurrent logout submissions share one request', async () => {
  const storage = installProfileStorage();
  let resolveDelete;
  const pending = new Promise((resolve) => {
    resolveDelete = resolve;
  });
  let deleteCalls = 0;
  const client = {
    delete() {
      deleteCalls += 1;
      return pending;
    },
  };

  try {
    const first = logoutCurrentDevice({ client });
    const second = logoutCurrentDevice({ client });

    assert.equal(first, second);
    assert.equal(deleteCalls, 1);

    resolveDelete({ data: null, meta: { requestId: 'req-concurrent' } });
    const [firstResult, secondResult] = await Promise.all([first, second]);

    assert.deepEqual(firstResult, secondResult);
    assert.equal(deleteCalls, 1);
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
  } finally {
    storage.restore();
  }
});

test('an expired session does not claim a successful logout', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 401,
    code: 'SESSION_REQUIRED',
    message: 'A valid session is required.',
  });
  const { client } = createClient({ error });

  try {
    await assert.rejects(
      logoutCurrentDevice({ client }),
      received => received === error,
    );

    assert.notEqual(storage.values.get(PLAYER_PROFILE_STORAGE_KEY), undefined);
    assert.equal(getLogoutErrorMessage(error), 'Your game session has already expired.');
  } finally {
    storage.restore();
  }
});

test('logout failures use player-safe copy', () => {
  assert.equal(
    getLogoutErrorMessage(new ApiError({ code: 'DATABASE_UNAVAILABLE', message: 'technical' })),
    'The UMO server is temporarily unavailable. Please try again.',
  );
  assert.equal(
    getLogoutErrorMessage(new ApiError({ code: 'RATE_LIMITED', message: 'technical' })),
    'Too many logout attempts. Wait a moment and try again.',
  );
  assert.equal(
    getLogoutErrorMessage(new ApiError({ code: 'UNKNOWN_CODE', message: 'technical' })),
    'You could not be logged out. Please try again.',
  );
});

test('the next startup returns to onboarding after a confirmed logout', async () => {
  const storage = installProfileStorage();

  try {
    await logoutCurrentDevice({ client: createClient().client });
    assert.equal(getPlayerProfile(), null);

    const result = await restorePlayerProfile({
      client: {
        async get() {
          throw new ApiError({
            status: 403,
            code: 'ACCOUNT_REQUIRED',
            message: 'No player account is linked to this session.',
          });
        },
      },
      ensureSessionImpl: async () => ({ hasAccount: false }),
      registerPlayerImpl: async () => {
        throw new Error('A logged-out cache must never be registered automatically.');
      },
    });

    assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
    assert.equal(result.profile, null);
  } finally {
    storage.restore();
  }
});
