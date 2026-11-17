import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_AVATAR_IDS } from '../src/models/player.model.js';
import {
  normalizeDisplayName,
  normalizeUsername,
  validateCreateAccountBody,
  validateProfileUpdateBody,
  validateUsernameBody,
  validateUsernameParam,
} from '../src/utils/playerInput.js';

const AVATAR_ID = PLAYER_AVATAR_IDS[0];

function assertValidationError(fn, field) {
  assert.throws(fn, (error) => {
    assert.equal(error.name, 'AppError');
    assert.equal(error.statusCode, 400);
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.ok(error.details?.fields?.[field], `expected an error for "${field}"`);
    return true;
  });
}

test('normalizes usernames and display names like the Player model', () => {
  assert.equal(normalizeUsername('  MixedCase_1 '), 'mixedcase_1');
  assert.equal(normalizeUsername(42), '');
  assert.equal(normalizeDisplayName('  Alice   Smith  '), 'Alice Smith');
  assert.equal(normalizeDisplayName(null), '');
});

test('accepts valid account creation payloads with and without a username', () => {
  assert.deepEqual(
    validateCreateAccountBody({ displayName: '  Alice  ', avatarId: AVATAR_ID }),
    { displayName: 'Alice', avatarId: AVATAR_ID },
  );

  assert.deepEqual(
    validateCreateAccountBody({
      displayName: 'Alice',
      avatarId: AVATAR_ID,
      username: '  Alice_01 ',
    }),
    { displayName: 'Alice', avatarId: AVATAR_ID, username: 'alice_01' },
  );

  // A blank optional username means "register later".
  assert.deepEqual(
    validateCreateAccountBody({ displayName: 'Alice', avatarId: AVATAR_ID, username: '   ' }),
    { displayName: 'Alice', avatarId: AVATAR_ID },
  );
});

test('rejects missing or invalid display names and avatars', () => {
  assertValidationError(
    () => validateCreateAccountBody({ avatarId: AVATAR_ID }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'A', avatarId: AVATAR_ID }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'a'.repeat(21), avatarId: AVATAR_ID }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice' }),
    'avatarId',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice', avatarId: 'not-approved.png' }),
    'avatarId',
  );
});

test('rejects invalid usernames during account creation', () => {
  for (const username of ['ab', 'a'.repeat(17), 'bad-name', 'bad name', 'éclair']) {
    assertValidationError(
      () => validateCreateAccountBody({ displayName: 'Alice', avatarId: AVATAR_ID, username }),
      'username',
    );
  }
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice', avatarId: AVATAR_ID, username: 123 }),
    'username',
  );
});

test('rejects unknown and restricted account-creation fields', () => {
  for (const field of ['playerId', 'matchesCompleted', 'usernameChangeCount', 'createdAt', '_id']) {
    assertValidationError(
      () => validateCreateAccountBody({
        displayName: 'Alice',
        avatarId: AVATAR_ID,
        [field]: 'malicious',
      }),
      field,
    );
  }
});

test('profile updates allow only displayName and avatarId', () => {
  assert.deepEqual(
    validateProfileUpdateBody({ displayName: '  New   Name ', avatarId: AVATAR_ID }),
    { displayName: 'New Name', avatarId: AVATAR_ID },
  );

  assertValidationError(() => validateProfileUpdateBody({}), 'body');

  for (const field of [
    'playerId',
    'username',
    'usernameChangeCount',
    'usernameChangedAt',
    'matchesCompleted',
    'matchesAtChange',
    'createdAt',
  ]) {
    assertValidationError(
      () => validateProfileUpdateBody({ displayName: 'Alice', [field]: 99 }),
      field,
    );
  }
});

test('profile updates validate provided values', () => {
  assertValidationError(() => validateProfileUpdateBody({ displayName: 'A' }), 'displayName');
  assertValidationError(() => validateProfileUpdateBody({ avatarId: 'nope.png' }), 'avatarId');
});

test('username bodies require exactly one valid username field', () => {
  assert.equal(validateUsernameBody({ username: '  Alice_01 ' }), 'alice_01');

  assertValidationError(() => validateUsernameBody({}), 'username');
  assertValidationError(() => validateUsernameBody({ username: 'ab' }), 'username');
  assertValidationError(() => validateUsernameBody({ username: 'bad-name' }), 'username');
  assertValidationError(
    () => validateUsernameBody({ username: 'alice', extra: true }),
    'extra',
  );
});

test('username path parameters follow the same rules', () => {
  assert.equal(validateUsernameParam('  MixedCase_1 '), 'mixedcase_1');
  assertValidationError(() => validateUsernameParam('x'), 'username');
  assertValidationError(() => validateUsernameParam('bad-name'), 'username');
});

test('non-object bodies are rejected', () => {
  assertValidationError(() => validateCreateAccountBody('not-json'), 'body');
  assertValidationError(() => validateProfileUpdateBody([]), 'body');
  assertValidationError(() => validateUsernameBody(null), 'username');
});
