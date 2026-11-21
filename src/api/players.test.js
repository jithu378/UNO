import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import {
  getRegistrationErrors,
  registerPlayer,
  toPlayerProfile,
} from './players.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
const DOB = '1998-02-28';
const SERVER_PLAYER = {
  playerId: `UMO-${'A'.repeat(32)}`,
  displayName: 'Alice',
  username: 'alice_01',
  avatarId: AVATAR_ID,
  createdAt: '2026-06-01T12:00:00.000Z',
};

function createHarness({ ensureError, postError, postResult } = {}) {
  const calls = { ensure: 0, post: [] };
  const client = {
    async post(...args) {
      calls.post.push(args);
      if (postError) throw postError;
      return postResult ?? { data: SERVER_PLAYER, meta: { requestId: 'req-player' } };
    },
  };
  const ensureSessionImpl = async () => {
    calls.ensure += 1;
    if (ensureError) throw ensureError;
    return { hasAccount: false };
  };

  return { client, ensureSessionImpl, calls };
}

test('registration succeeds with the server-authored player profile', async () => {
  const harness = createHarness();

  const player = await registerPlayer({
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
    dob: DOB,
    ...harness,
  });

  assert.deepEqual(player, SERVER_PLAYER);
  assert.equal(harness.calls.ensure, 1);
  assert.equal(harness.calls.post.length, 1);
});

test('registration sends only allowlisted server input fields', async () => {
  const harness = createHarness();

  await registerPlayer({
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
    dob: DOB,
    playerId: `UMO-${'B'.repeat(32)}`,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...harness,
  });

  assert.deepEqual(harness.calls.post, [[
    '/players',
    {
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob: DOB,
    },
  ]]);
});

test('registration includes a valid DOB and never invents one', async () => {
  const withDob = createHarness();
  await registerPlayer({
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
    dob: DOB,
    ...withDob,
  });

  assert.deepEqual(withDob.calls.post, [[
    '/players',
    {
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob: DOB,
    },
  ]]);

  // A missing or malformed local value is never replaced with a substitute.
  // The server rejects the resulting request because DOB is mandatory.
  for (const dob of ['2026-02-30', 'yesterday', null, undefined]) {
    const harness = createHarness();
    await registerPlayer({
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob,
      ...harness,
    });

    assert.equal(Object.hasOwn(harness.calls.post[0][1], 'dob'), false);
  }

  // A date-only value is forwarded as-is so the server can perform its
  // authoritative future-date check.
  const futureHarness = createHarness();
  await registerPlayer({
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
    dob: '2999-01-01',
    ...futureHarness,
  });

  assert.equal(futureHarness.calls.post[0][1].dob, '2999-01-01');
});

test('the authenticated player payload may include a validated DOB', () => {
  const withDob = toPlayerProfile({
    data: { ...SERVER_PLAYER, dob: '1998-02-28' },
    meta: { requestId: 'req-dob' },
  });
  assert.equal(withDob.dob, '1998-02-28');

  // A legacy account has no DOB; no key is fabricated.
  const legacy = toPlayerProfile({ data: { ...SERVER_PLAYER, dob: null } });
  assert.equal(Object.hasOwn(legacy, 'dob'), false);

  assert.throws(
    () => toPlayerProfile({ data: { ...SERVER_PLAYER, dob: '2026-02-30' } }),
    error => error.code === 'INVALID_RESPONSE',
  );
  assert.throws(
    () => toPlayerProfile({ data: { ...SERVER_PLAYER, dob: 19980228 } }),
    error => error.code === 'INVALID_RESPONSE',
  );
});

test('a duplicate username rejects and maps to the username field', async () => {
  const error = new ApiError({
    status: 409,
    code: 'USERNAME_TAKEN',
    message: 'That username is already taken.',
  });
  const harness = createHarness({ postError: error });

  await assert.rejects(
    registerPlayer({
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob: DOB,
      ...harness,
    }),
    received => received === error,
  );

  assert.deepEqual(getRegistrationErrors(error), {
    username: 'That username is already taken. Choose another one.',
  });
});

test('backend validation field errors map to profile form fields', () => {
  const error = new ApiError({
    status: 400,
    code: 'VALIDATION_ERROR',
    message: 'The request contains invalid data.',
    details: {
      fields: {
        displayName: 'Display name must be between 2 and 20 characters.',
        username: 'Username may contain only letters, numbers, and underscores.',
        avatarId: 'Choose a valid avatar.',
        body: 'A JSON object is required.',
      },
    },
  });

  assert.deepEqual(getRegistrationErrors(error), {
    displayName: 'Display name must be between 2 and 20 characters.',
    username: 'Username may contain only letters, numbers, and underscores.',
    avatar: 'Choose a valid avatar.',
    form: 'A JSON object is required.',
  });

  // DOB is collected before this form, so a server rejection is reported as a
  // form-level error rather than being mapped onto an unrelated field.
  const dobError = new ApiError({
    status: 400,
    code: 'VALIDATION_ERROR',
    message: 'The request contains invalid data.',
    details: { fields: { dob: 'Date of birth is required.' } },
  });
  assert.deepEqual(getRegistrationErrors(dobError), {
    form: 'Date of birth is required.',
  });
});

test('session bootstrap failure prevents account registration', async () => {
  const error = new ApiError({
    code: 'NETWORK_ERROR',
    message: 'The UMO server could not be reached.',
  });
  const harness = createHarness({ ensureError: error });

  await assert.rejects(
    registerPlayer({
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob: DOB,
      ...harness,
    }),
    received => received === error,
  );

  assert.equal(harness.calls.ensure, 1);
  assert.equal(harness.calls.post.length, 0);
});

test('registration request failure propagates after session bootstrap', async () => {
  const error = new ApiError({
    status: 500,
    code: 'HTTP_ERROR',
    message: 'The request failed (HTTP 500).',
  });
  const harness = createHarness({ postError: error });

  await assert.rejects(
    registerPlayer({
      displayName: 'Alice',
      username: 'alice_01',
      avatarId: AVATAR_ID,
      dob: DOB,
      ...harness,
    }),
    received => received === error,
  );

  assert.equal(harness.calls.ensure, 1);
  assert.equal(harness.calls.post.length, 1);
});

test('concurrent submissions share one registration request', async () => {
  let resolveRegistration;
  const pending = new Promise(resolve => {
    resolveRegistration = resolve;
  });
  const harness = createHarness({ postResult: pending });
  const options = {
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
    dob: DOB,
    ...harness,
  };

  const first = registerPlayer(options);
  const second = registerPlayer(options);

  assert.equal(first, second);
  assert.equal(harness.calls.ensure, 1);

  // The POST begins after the session bootstrap resolves.
  await Promise.resolve();

  assert.equal(harness.calls.post.length, 1);

  resolveRegistration({ data: SERVER_PLAYER, meta: { requestId: 'req-player' } });
  const [firstResult, secondResult] = await Promise.all([first, second]);

  assert.deepEqual(firstResult, SERVER_PLAYER);
  assert.deepEqual(secondResult, SERVER_PLAYER);
});

test('error mapping includes required session and transport failures', () => {
  for (const code of [
    'ACCOUNT_ALREADY_EXISTS',
    'ACCOUNT_REQUIRED',
    'SESSION_REQUIRED',
    'NETWORK_ERROR',
    'REQUEST_TIMEOUT',
    'HTTP_ERROR',
  ]) {
    const errors = getRegistrationErrors(new ApiError({ code, message: 'technical detail' }));
    assert.equal(typeof errors.form, 'string');
    assert.ok(errors.form.length > 0);
    assert.equal(errors.form.includes('technical detail'), false);
  }
});
