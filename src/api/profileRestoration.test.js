import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import { PROFILE_RESTORATION_STATUS, restorePlayerProfile } from './profileRestoration.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';

const SERVER_PLAYER = {
  playerId: `UMO-${'A'.repeat(32)}`,
  displayName: 'Alice',
  username: 'alice_01',
  avatarId: AVATAR_ID,
  createdAt: '2026-06-01T12:00:00.000Z',
};

const LEGACY_PROFILE = {
  playerId: `UMO-${'B'.repeat(32)}`,
  displayName: 'Legacy Alice',
  username: 'legacy_alice',
  avatarId: AVATAR_ID,
  createdAt: '2025-01-01T00:00:00.000Z',
};

function apiError(code, extra = {}) {
  return new ApiError({ code, message: `backend detail for ${code}`, ...extra });
}

function createHarness({
  getHandler,
  legacyProfile = null,
  localDOB = null,
  registerResult,
  registerError,
  saveResult,
  saveDOBResult = true,
  accountLinked = false,
  clearResult = true,
} = {}) {
  const calls = {
    ensure: 0,
    get: [],
    register: [],
    save: [],
    saveDOB: [],
    localReads: 0,
    localDOBReads: 0,
    clear: 0,
  };

  const client = {
    async get(...args) {
      calls.get.push(args);
      return getHandler(...args, calls.get.length - 1);
    },
  };

  const ensureSessionImpl = async () => {
    calls.ensure += 1;
    return { hasAccount: false };
  };

  const registerPlayerImpl = async (options) => {
    calls.register.push(options);
    if (registerError) throw registerError;
    return registerResult ?? SERVER_PLAYER;
  };

  const getLocalProfile = () => {
    calls.localReads += 1;
    return legacyProfile;
  };

  const getLocalDOB = () => {
    calls.localDOBReads += 1;
    return localDOB;
  };

  const saveLocalDOB = (dob) => {
    calls.saveDOB.push(dob);
    return saveDOBResult;
  };

  const saveProfile = (profile) => {
    calls.save.push(profile);
    return saveResult ?? { success: true, profile };
  };

  const isAccountLinked = () => accountLinked;

  const clearProfile = () => {
    calls.clear += 1;
    return clearResult;
  };

  return {
    calls,
    client,
    ensureSessionImpl,
    registerPlayerImpl,
    getLocalProfile,
    getLocalDOB,
    saveLocalDOB,
    isAccountLinked,
    clearProfile,
    saveProfile,
  };
}

function restoreOptions(harness) {
  return {
    client: harness.client,
    ensureSessionImpl: harness.ensureSessionImpl,
    registerPlayerImpl: harness.registerPlayerImpl,
    getLocalProfile: harness.getLocalProfile,
    getLocalDOB: harness.getLocalDOB,
    saveLocalDOB: harness.saveLocalDOB,
    isAccountLinked: harness.isAccountLinked,
    clearProfile: harness.clearProfile,
    saveProfile: harness.saveProfile,
  };
}

test('restores the server-linked player and caches it', async () => {
  const harness = createHarness({
    getHandler: () => ({ data: SERVER_PLAYER, meta: { requestId: 'req-me' } }),
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.AUTHENTICATED);
  assert.deepEqual(result.profile, SERVER_PLAYER);
  assert.equal(harness.calls.ensure, 1);
  assert.deepEqual(harness.calls.get, [['/players/me']]);
  assert.equal(harness.calls.register.length, 0);
  assert.deepEqual(harness.calls.save, [SERVER_PLAYER]);
});

test('a server-confirmed DOB is cached and replaces a stale local value', async () => {
  const serverPlayer = { ...SERVER_PLAYER, dob: '1998-02-28' };
  const harness = createHarness({
    getHandler: () => ({ data: serverPlayer, meta: { requestId: 'req-me' } }),
    localDOB: '1990-01-01',
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.AUTHENTICATED);
  assert.equal(result.dob, '1998-02-28');
  assert.deepEqual(harness.calls.saveDOB, ['1998-02-28']);
  // A server DOB means the stale local value is never consulted.
  assert.equal(harness.calls.localDOBReads, 0);
});

test('a legacy account without a server DOB keeps the local cache unchanged', async () => {
  const harness = createHarness({
    getHandler: () => ({ data: SERVER_PLAYER, meta: { requestId: 'req-me' } }),
    localDOB: '1990-01-01',
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.AUTHENTICATED);
  assert.equal(result.dob, null);
  assert.deepEqual(harness.calls.saveDOB, []);
});

test('a DOB cache failure does not invalidate the authenticated profile', async () => {
  const serverPlayer = { ...SERVER_PLAYER, dob: '1998-02-28' };
  const harness = createHarness({
    getHandler: () => ({ data: serverPlayer, meta: { requestId: 'req-me' } }),
    saveDOBResult: false,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.AUTHENTICATED);
  assert.equal(result.dob, '1998-02-28');
  assert.deepEqual(harness.calls.saveDOB, ['1998-02-28']);
});

test('an anonymous session without a legacy profile goes to onboarding', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
  assert.equal(result.profile, null);
  assert.equal(harness.calls.register.length, 0);
  assert.deepEqual(harness.calls.save, []);
});

test('an account-linked cache is cleared after its session expires', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: SERVER_PLAYER,
    accountLinked: true,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
  assert.equal(result.profile, null);
  assert.equal(harness.calls.register.length, 0);
  assert.equal(harness.calls.clear, 1);
  assert.deepEqual(harness.calls.save, []);
});

test('a failed cache cleanup still returns to onboarding without registering', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: SERVER_PLAYER,
    accountLinked: true,
    clearResult: false,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
  assert.equal(result.profile, null);
  assert.equal(harness.calls.register.length, 0);
  assert.equal(harness.calls.clear, 1);
});

test('an expired session that stays invalid never registers a new account', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('SESSION_REQUIRED', { status: 401 });
    },
    legacyProfile: SERVER_PLAYER,
    accountLinked: true,
  });

  await assert.rejects(
    restorePlayerProfile(restoreOptions(harness)),
    error => error.code === 'SESSION_REQUIRED',
  );

  assert.equal(harness.calls.register.length, 0);
  assert.equal(harness.calls.clear, 0);
  assert.deepEqual(harness.calls.save, []);
});

test('migrates a valid legacy profile with only its profile fields', async () => {
  const migrated = {
    ...SERVER_PLAYER,
    playerId: `UMO-${'C'.repeat(32)}`,
    displayName: LEGACY_PROFILE.displayName,
    username: LEGACY_PROFILE.username,
  };
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerResult: migrated,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.MIGRATED);
  assert.deepEqual(result.profile, migrated);
  assert.equal(harness.calls.register.length, 1);

  const registration = harness.calls.register[0];
  assert.equal(registration.displayName, LEGACY_PROFILE.displayName);
  assert.equal(registration.username, LEGACY_PROFILE.username);
  assert.equal(registration.avatarId, LEGACY_PROFILE.avatarId);
  assert.equal(registration.dob, '1995-05-05');
  assert.equal(Object.hasOwn(registration, 'playerId'), false);
  assert.equal(Object.hasOwn(registration, 'createdAt'), false);
});

test('legacy migration carries an existing local DOB into the new account', async () => {
  const migrated = { ...SERVER_PLAYER, dob: '1995-05-05' };
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerResult: migrated,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.MIGRATED);
  assert.equal(harness.calls.register[0].dob, '1995-05-05');
  // The registration response is public; the local DOB cache remains the copy.
  assert.equal(result.dob, null);
});

test('a valid legacy profile without a local DOB requires DOB collection before registering', async () => {
  for (const localDOB of [null, '', '2026-02-30', '2999-01-01']) {
    const harness = createHarness({
      getHandler: () => {
        throw apiError('ACCOUNT_REQUIRED', { status: 403 });
      },
      legacyProfile: LEGACY_PROFILE,
      localDOB,
    });

    const result = await restorePlayerProfile(restoreOptions(harness));

    assert.equal(result.status, PROFILE_RESTORATION_STATUS.LEGACY_DOB_REQUIRED);
    assert.equal(result.profile, null);
    assert.equal(result.dob, null);
    assert.equal(harness.calls.register.length, 0);
    assert.deepEqual(harness.calls.save, []);
  }
});

test('legacy DOB-required status is cleared once a valid DOB is cached', async () => {
  const migrated = { ...SERVER_PLAYER, playerId: `UMO-${'C'.repeat(32)}` };
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerResult: migrated,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.MIGRATED);
  assert.equal(harness.calls.register.length, 1);
  assert.equal(harness.calls.register[0].dob, '1995-05-05');
});

test('migration replaces the old client-generated player ID', async () => {
  const migrated = { ...SERVER_PLAYER, playerId: `UMO-${'C'.repeat(32)}` };
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerResult: migrated,
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.profile.playerId, migrated.playerId);
  assert.notEqual(result.profile.playerId, LEGACY_PROFILE.playerId);
  assert.deepEqual(harness.calls.save, [migrated]);
});

test('an expired session is bootstrapped and GET /players/me retries once', async () => {
  const harness = createHarness({
    getHandler: (_path, attempt) => {
      if (attempt === 0) throw apiError('SESSION_REQUIRED', { status: 401 });
      return { data: SERVER_PLAYER, meta: { requestId: 'req-retry' } };
    },
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.AUTHENTICATED);
  assert.equal(harness.calls.ensure, 2);
  assert.equal(harness.calls.get.length, 2);
});

test('a session that stays invalid is not retried more than once', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('SESSION_REQUIRED', { status: 401 });
    },
  });

  await assert.rejects(
    restorePlayerProfile(restoreOptions(harness)),
    error => error.code === 'SESSION_REQUIRED',
  );

  assert.equal(harness.calls.ensure, 2);
  assert.equal(harness.calls.get.length, 2);
  assert.equal(harness.calls.register.length, 0);
});

test('a network failure preserves the local profile and does not register', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('NETWORK_ERROR');
    },
    legacyProfile: LEGACY_PROFILE,
  });

  await assert.rejects(
    restorePlayerProfile(restoreOptions(harness)),
    error => error.code === 'NETWORK_ERROR',
  );

  assert.equal(harness.calls.register.length, 0);
  assert.deepEqual(harness.calls.save, []);
  assert.equal(harness.calls.localReads, 0);
});

test('concurrent restores share one migration', async () => {
  let rejectGet;
  const pendingGet = new Promise((_resolve, reject) => {
    rejectGet = reject;
  });
  const harness = createHarness({
    getHandler: () => pendingGet,
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
  });
  const options = restoreOptions(harness);

  const first = restorePlayerProfile(options);
  const second = restorePlayerProfile(options);

  assert.equal(first, second);

  rejectGet(apiError('ACCOUNT_REQUIRED', { status: 403 }));
  await Promise.all([first, second]);

  assert.equal(harness.calls.get.length, 1);
  assert.equal(harness.calls.register.length, 1);
});

test('an invalid legacy profile goes to onboarding without registering', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: { ...LEGACY_PROFILE, username: '' },
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
  assert.equal(result.profile, null);
  assert.equal(harness.calls.register.length, 0);
  assert.deepEqual(harness.calls.save, []);
});

test('ACCOUNT_ALREADY_EXISTS is reported without a second registration', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerError: apiError('ACCOUNT_ALREADY_EXISTS', { status: 409 }),
  });

  await assert.rejects(
    restorePlayerProfile(restoreOptions(harness)),
    error => error.code === 'ACCOUNT_ALREADY_EXISTS',
  );

  assert.equal(harness.calls.register.length, 1);
  assert.deepEqual(harness.calls.save, []);
});

test('an unavailable legacy username falls back to onboarding without losing data', async () => {
  const harness = createHarness({
    getHandler: () => {
      throw apiError('ACCOUNT_REQUIRED', { status: 403 });
    },
    legacyProfile: LEGACY_PROFILE,
    localDOB: '1995-05-05',
    registerError: apiError('USERNAME_TAKEN', { status: 409 }),
  });

  const result = await restorePlayerProfile(restoreOptions(harness));

  assert.equal(result.status, PROFILE_RESTORATION_STATUS.ONBOARDING);
  assert.equal(harness.calls.register.length, 1);
  assert.deepEqual(harness.calls.save, []);
});
