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
const DOB = '1998-02-28';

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
    validateCreateAccountBody({ displayName: '  Alice  ', avatarId: AVATAR_ID, dob: DOB }),
    { displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB },
  );

  assert.deepEqual(
    validateCreateAccountBody({
      displayName: 'Alice',
      avatarId: AVATAR_ID,
      username: '  Alice_01 ',
      dob: DOB,
    }),
    { displayName: 'Alice', avatarId: AVATAR_ID, username: 'alice_01', dob: DOB },
  );

  // A blank optional username means "register later".
  assert.deepEqual(
    validateCreateAccountBody({
      displayName: 'Alice',
      avatarId: AVATAR_ID,
      username: '   ',
      dob: DOB,
    }),
    { displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB },
  );
});

test('date of birth is mandatory for new account registration', () => {
  const now = new Date('2026-06-01T12:00:00.000Z');

  assert.deepEqual(
    validateCreateAccountBody(
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB },
      { now },
    ),
    { displayName: 'Alice', avatarId: AVATAR_ID, dob: DOB },
  );

  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice', avatarId: AVATAR_ID }, { now }),
    'dob',
  );
  assertValidationError(
    () => validateCreateAccountBody(
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: null },
      { now },
    ),
    'dob',
  );
  assertValidationError(
    () => validateCreateAccountBody(
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: undefined },
      { now },
    ),
    'dob',
  );
});

test('rejects malformed, impossible, too-early and future dates of birth', () => {
  const now = new Date('2026-06-01T00:30:00.000Z');

  for (const dob of [
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '01-01-1990',
    '1990-1-01',
    'not-a-date',
    '',
    19900101,
    null,
  ]) {
    assertValidationError(
      () => validateCreateAccountBody(
        { displayName: 'Alice', avatarId: AVATAR_ID, dob },
        { now },
      ),
      'dob',
    );
  }

  assertValidationError(
    () => validateCreateAccountBody(
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: '1899-12-31' },
      { now },
    ),
    'dob',
  );

  // 2026-06-02 is not yet a valid "today" anywhere at 00:30 UTC.
  assertValidationError(
    () => validateCreateAccountBody(
      { displayName: 'Alice', avatarId: AVATAR_ID, dob: '2026-06-02' },
      { now },
    ),
    'dob',
  );
});

test('rejects missing or invalid display names and avatars', () => {
  assertValidationError(
    () => validateCreateAccountBody({ avatarId: AVATAR_ID, dob: DOB }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'A', avatarId: AVATAR_ID, dob: DOB }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'a'.repeat(21), avatarId: AVATAR_ID, dob: DOB }),
    'displayName',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice', dob: DOB }),
    'avatarId',
  );
  assertValidationError(
    () => validateCreateAccountBody({ displayName: 'Alice', avatarId: 'not-approved.png', dob: DOB }),
    'avatarId',
  );
});

test('rejects invalid usernames during account creation', () => {
  for (const username of ['ab', 'a'.repeat(17), 'bad-name', 'bad name', 'éclair']) {
    assertValidationError(
      () => validateCreateAccountBody({
        displayName: 'Alice',
        avatarId: AVATAR_ID,
        username,
        dob: DOB,
      }),
      'username',
    );
  }
  assertValidationError(
    () => validateCreateAccountBody({
      displayName: 'Alice',
      avatarId: AVATAR_ID,
      username: 123,
      dob: DOB,
    }),
    'username',
  );
});

test('rejects unknown and restricted account-creation fields', () => {
  for (const field of ['playerId', 'matchesCompleted', 'usernameChangeCount', 'createdAt', '_id']) {
    assertValidationError(
      () => validateCreateAccountBody({
        displayName: 'Alice',
        avatarId: AVATAR_ID,
        dob: DOB,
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
    'dob',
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
