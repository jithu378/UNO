import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './client.js';
import { getRegistrationErrors, registerPlayer } from './players.js';

const AVATAR_ID = '639ce48f-1b48-4a00-9cf4-2835497f54d3.png';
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
    ...harness,
  });

  assert.deepEqual(player, SERVER_PLAYER);
  assert.equal(harness.calls.ensure, 1);
  assert.equal(harness.calls.post.length, 1);
});

test('registration sends only displayName, username and avatarId', async () => {
  const harness = createHarness();

  await registerPlayer({
    displayName: 'Alice',
    username: 'alice_01',
    avatarId: AVATAR_ID,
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
    },
  ]]);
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
