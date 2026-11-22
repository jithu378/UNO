import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import {
  ACCOUNT_DELETION_STATUS,
  deletePlayerAccount,
  getAccountDeletionErrorMessage,
  isTerminalAccountDeletionError,
} from './deleteAccount.js';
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
const DOB_KEY = 'umo_user_dob_v1';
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

function installProfileStorage(extra = {}) {
  return installStorage({
    [PLAYER_PROFILE_STORAGE_KEY]: JSON.stringify(SERVER_PROFILE),
    [PLAYER_ACCOUNT_LINK_KEY]: 'true',
    [DOB_KEY]: '1999-04-12',
    umo_unrelated_setting: 'keep-me',
    ...extra,
  });
}

function createClient({ error, deleteImpl } = {}) {
  const calls = { delete: [], post: [], get: [] };
  const client = {
    async delete(...args) {
      calls.delete.push(args);
      if (deleteImpl) return deleteImpl(...args);
      if (error) throw error;
      return { data: null, meta: { requestId: 'req-delete-account' } };
    },
    async post(...args) {
      calls.post.push(args);
      throw new Error('Account deletion must never create a session.');
    },
    async get(...args) {
      calls.get.push(args);
      throw new Error('Account deletion must never fetch a profile.');
    },
  };
  return { client, calls };
}

test('a confirmed deletion clears the profile, account marker, and DOB', async () => {
  const storage = installProfileStorage({
    [`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`]: JSON.stringify({ data: 'legacy' }),
  });
  const { client, calls } = createClient();

  try {
    const result = await deletePlayerAccount({ client });

    // No body and no logout/session bootstrap: the cookie is the credential.
    assert.deepEqual(calls.delete, [['/players/me']]);
    assert.deepEqual(calls.post, []);
    assert.deepEqual(calls.get, []);
    assert.deepEqual(result, {
      status: ACCOUNT_DELETION_STATUS.DELETED,
      cacheCleared: true,
    });

    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
    assert.equal(storage.values.has(`${PLAYER_PROFILE_STORAGE_KEY}_unreadable`), false);
    assert.equal(storage.values.has(PLAYER_ACCOUNT_LINK_KEY), false);
    assert.equal(storage.values.has(DOB_KEY), false);
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
    assert.equal(getPlayerProfile(), null);
    assert.equal(isPlayerProfileAccountLinked(), false);
  } finally {
    storage.restore();
  }
});

test('account data is cleared profile-first so the DOB never outlives its owner', async () => {
  const order = [];
  const { client } = createClient();

  await deletePlayerAccount({
    client,
    clearProfileCache: () => {
      order.push('profile');
      return false;
    },
    clearLocalDOB: () => {
      order.push('dob');
      return true;
    },
  });

  assert.deepEqual(order, ['profile', 'dob']);
});

test('a retryable failure preserves the profile, marker, and DOB', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 0,
    code: 'NETWORK_ERROR',
    message: 'The UMO server could not be reached.',
  });
  const { client, calls } = createClient({ error });

  try {
    await assert.rejects(
      deletePlayerAccount({ client }),
      received => received === error,
    );

    assert.deepEqual(calls.delete, [['/players/me']]);
    assert.deepEqual(JSON.parse(storage.values.get(PLAYER_PROFILE_STORAGE_KEY)), SERVER_PROFILE);
    assert.equal(storage.values.get(PLAYER_ACCOUNT_LINK_KEY), 'true');
    assert.equal(storage.values.get(DOB_KEY), '1999-04-12');
    assert.notEqual(getPlayerProfile(), null);
  } finally {
    storage.restore();
  }
});

test('a failed attempt can be retried and then succeeds', async () => {
  const storage = installProfileStorage();
  const rateLimited = new ApiError({
    status: 429,
    code: 'RATE_LIMITED',
    message: 'Too many requests.',
  });
  let failNext = true;
  const { client, calls } = createClient({
    deleteImpl: async () => {
      if (failNext) {
        failNext = false;
        throw rateLimited;
      }
      return { data: null, meta: { requestId: 'req-retry' } };
    },
  });

  try {
    await assert.rejects(deletePlayerAccount({ client }), received => received === rateLimited);
    assert.equal(storage.values.get(DOB_KEY), '1999-04-12');

    const result = await deletePlayerAccount({ client });

    assert.equal(result.status, ACCOUNT_DELETION_STATUS.DELETED);
    assert.equal(calls.delete.length, 2);
    assert.equal(storage.values.has(DOB_KEY), false);
  } finally {
    storage.restore();
  }
});

test('a terminal 401 clears local account data without claiming deletion', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 401,
    code: 'SESSION_REQUIRED',
    message: 'A valid session is required.',
  });
  const { client, calls } = createClient({ error });

  try {
    assert.equal(isTerminalAccountDeletionError(error), true);

    const result = await deletePlayerAccount({ client });

    assert.deepEqual(result, { status: ACCOUNT_DELETION_STATUS.SESSION_ENDED });
    assert.deepEqual(calls.delete, [['/players/me']]);
    assert.deepEqual(calls.post, []);
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
    assert.equal(storage.values.has(PLAYER_ACCOUNT_LINK_KEY), false);
    assert.equal(storage.values.has(DOB_KEY), false);
    assert.equal(storage.values.get('umo_unrelated_setting'), 'keep-me');
  } finally {
    storage.restore();
  }
});

test('a terminal 403 clears local account data without claiming deletion', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 403,
    code: 'ACCOUNT_REQUIRED',
    message: 'No player account is linked to this session.',
  });
  const { client } = createClient({ error });

  try {
    assert.equal(isTerminalAccountDeletionError(error), true);

    const result = await deletePlayerAccount({ client });

    assert.deepEqual(result, { status: ACCOUNT_DELETION_STATUS.SESSION_ENDED });
    assert.equal(storage.values.has(PLAYER_PROFILE_STORAGE_KEY), false);
    assert.equal(storage.values.has(DOB_KEY), false);
  } finally {
    storage.restore();
  }
});

test('a 5xx failure is not treated as a terminal session state', async () => {
  const storage = installProfileStorage();
  const error = new ApiError({
    status: 503,
    code: 'DATABASE_UNAVAILABLE',
    message: 'The database is unavailable.',
  });
  const { client } = createClient({ error });

  try {
    assert.equal(isTerminalAccountDeletionError(error), false);

    await assert.rejects(deletePlayerAccount({ client }), received => received === error);
    assert.equal(storage.values.get(DOB_KEY), '1999-04-12');
  } finally {
    storage.restore();
  }
});

test('concurrent deletion submissions share one request', async () => {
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
    const first = deletePlayerAccount({ client });
    const second = deletePlayerAccount({ client });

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

test('deletion failures use player-safe copy', () => {
  assert.equal(
    getAccountDeletionErrorMessage(new ApiError({ code: 'RATE_LIMITED', message: 'technical' })),
    'Too many account deletion attempts. Wait a moment and try again.',
  );
  assert.equal(
    getAccountDeletionErrorMessage(new ApiError({ code: 'DATABASE_UNAVAILABLE', message: 'technical' })),
    'The UMO server is temporarily unavailable. Please try again.',
  );
  assert.equal(
    getAccountDeletionErrorMessage(new ApiError({ code: 'NETWORK_ERROR', message: 'technical' })),
    'The UMO server could not be reached. Check your connection and try again.',
  );
  assert.equal(
    getAccountDeletionErrorMessage(new ApiError({ code: 'UNKNOWN_CODE', message: 'technical' })),
    'Your account could not be deleted. Please try again.',
  );
});

test('the next startup returns to onboarding after a confirmed deletion', async () => {
  const storage = installProfileStorage();

  try {
    await deletePlayerAccount({ client: createClient().client });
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
        throw new Error('A deleted account must never be registered automatically.');
      },
    });

    assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
    assert.equal(result.profile, null);
  } finally {
    storage.restore();
  }
});
