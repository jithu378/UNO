import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DUPLICATE_KEY_ERROR_CODE,
  PLAYER_AVATAR_IDS,
  PLAYER_ID_PATTERN,
  Player,
  generatePlayerId,
  isDuplicateKeyError,
} from '../src/models/player.model.js';
import { PROFILE_AVATARS } from '../../src/data/profileAvatars.js';

const VALID_AVATAR_ID = PLAYER_AVATAR_IDS[0];

function baseFields(overrides = {}) {
  return {
    displayName: 'Player One',
    avatarId: VALID_AVATAR_ID,
    ...overrides,
  };
}

test('the server avatar allowlist matches the frontend PROFILE_AVATARS source', () => {
  assert.deepEqual(
    [...PLAYER_AVATAR_IDS],
    PROFILE_AVATARS.map(avatar => avatar.id),
  );
});

test('generatePlayerId produces unique UMO- prefixed 32-character hex IDs', () => {
  const ids = Array.from({ length: 250 }, () => generatePlayerId());

  for (const id of ids) {
    assert.match(id, PLAYER_ID_PATTERN);
    assert.equal(id.length, 36);
  }
  assert.equal(new Set(ids).size, ids.length);
});

test('new accounts receive backend-generated defaults', async () => {
  const player = new Player(baseFields());
  await player.validate();

  assert.match(player.playerId, PLAYER_ID_PATTERN);
  assert.equal(player.username, undefined);
  assert.equal(player.usernameChangeCount, 0);
  assert.equal(player.usernameChangedAt, null);
  assert.equal(player.matchesCompleted, 0);
  assert.equal(player.matchesAtChange, 0);
  // Accounts predating server-side DOB keep a null value; no date is invented.
  assert.equal(player.dob, null);
  assert.ok(player.createdAt instanceof Date);
  assert.ok(Number.isFinite(player.createdAt.getTime()));
});

test('date of birth is stored as a date-only string and validated', async () => {
  const player = new Player(baseFields({ dob: '1998-02-28' }));
  await player.validate();

  assert.equal(player.dob, '1998-02-28');
  assert.equal(player.toObject().dob, '1998-02-28');
  assert.equal(player.dob instanceof Date, false);

  await assert.rejects(
    () => new Player(baseFields({ dob: '1998-02-30' })).validate(),
    error => error.name === 'ValidationError' && Boolean(error.errors.dob),
  );
  await assert.rejects(
    () => new Player(baseFields({ dob: '2999-01-01' })).validate(),
    error => error.name === 'ValidationError' && Boolean(error.errors.dob),
  );
  await assert.rejects(
    () => new Player(baseFields({ dob: '1899-12-31' })).validate(),
    error => error.name === 'ValidationError' && Boolean(error.errors.dob),
  );
});

test('date of birth is excluded from player queries by default', () => {
  assert.equal(Player.schema.path('dob').options.select, false);
});

test('createAccount carries DOB without accepting a client-supplied identity', async () => {
  const player = Player.createAccount({ ...baseFields(), dob: '2001-09-11' });
  await player.validate();

  assert.equal(player.dob, '2001-09-11');
  assert.match(player.playerId, PLAYER_ID_PATTERN);
});

test('createdAt and playerId are immutable', () => {
  assert.equal(Player.schema.path('createdAt').options.immutable, true);
  assert.equal(Player.schema.path('playerId').options.immutable, true);
});

test('createAccount ignores a client-supplied playerId', async () => {
  const clientPlayerId = `UMO-${'A'.repeat(32)}`;
  const player = Player.createAccount({ ...baseFields(), playerId: clientPlayerId });
  await player.validate();

  assert.notEqual(player.playerId, clientPlayerId);
  assert.match(player.playerId, PLAYER_ID_PATTERN);
});

test('pending accounts can omit a username, and blank usernames are discarded', async () => {
  const withoutUsername = new Player(baseFields());
  await withoutUsername.validate();
  assert.equal(withoutUsername.username, undefined);

  const blankUsername = new Player(baseFields({ username: '   ' }));
  await blankUsername.validate();
  assert.equal(blankUsername.username, undefined);
});

test('usernames are normalized to lowercase and validated', async () => {
  const player = new Player(baseFields({ username: '  Alice_01 ' }));
  await player.validate();
  assert.equal(player.username, 'alice_01');

  const invalidUsernames = ['ab', 'a'.repeat(17), 'bad-name', 'bad name', 'éclair'];
  for (const username of invalidUsernames) {
    await assert.rejects(
      () => new Player(baseFields({ username })).validate(),
      { name: 'ValidationError' },
      `expected "${username}" to be rejected`,
    );
  }
});

test('case variants normalize to the same stored username', async () => {
  const upper = new Player(baseFields({ username: 'MixedCase_1' }));
  const lower = new Player(baseFields({ username: 'mixedcase_1' }));
  await upper.validate();
  await lower.validate();

  assert.equal(upper.username, lower.username);
});

test('display names are normalized and bounded at 2-20 characters', async () => {
  const player = new Player(baseFields({ displayName: '  Alice   Smith  ' }));
  await player.validate();
  assert.equal(player.displayName, 'Alice Smith');

  const invalidDisplayNames = ['A', 'a'.repeat(21), '   '];
  for (const displayName of invalidDisplayNames) {
    await assert.rejects(
      () => new Player(baseFields({ displayName })).validate(),
      { name: 'ValidationError' },
      `expected a ${displayName.length}-character display name to be rejected`,
    );
  }
});

test('avatarId must match the approved avatar list', async () => {
  const valid = new Player(baseFields());
  await valid.validate();

  await assert.rejects(
    () => new Player(baseFields({ avatarId: 'not-an-approved-avatar.png' })).validate(),
    error => error.name === 'ValidationError' && Boolean(error.errors.avatarId),
  );
  await assert.rejects(
    () => new Player(baseFields({ avatarId: undefined })).validate(),
    error => error.name === 'ValidationError' && Boolean(error.errors.avatarId),
  );
});

test('schema declares exactly the two required indexes', () => {
  const indexes = Player.schema.indexes();
  assert.equal(indexes.length, 2, 'no compound eligibility index should exist');

  const playerIdIndex = indexes.find(([keys]) => keys.playerId === 1);
  assert.ok(playerIdIndex, 'playerId index is missing');
  assert.equal(playerIdIndex[1].unique, true);

  const usernameIndex = indexes.find(([keys]) => keys.username === 1);
  assert.ok(usernameIndex, 'username index is missing');
  const [, usernameOptions] = usernameIndex;
  assert.equal(usernameOptions.unique, true);
  assert.equal(usernameOptions.collation.locale, 'en');
  assert.equal(usernameOptions.collation.strength, 2);
  assert.deepEqual(usernameOptions.partialFilterExpression, { username: { $type: 'string' } });
});

test('isDuplicateKeyError identifies duplicate-key failures per field', () => {
  const usernameDuplicate = {
    code: DUPLICATE_KEY_ERROR_CODE,
    keyPattern: { username: 1 },
    keyValue: { username: 'taken' },
  };
  const playerIdDuplicate = {
    code: DUPLICATE_KEY_ERROR_CODE,
    keyPattern: { playerId: 1 },
    keyValue: { playerId: `UMO-${'B'.repeat(32)}` },
  };

  assert.equal(isDuplicateKeyError(usernameDuplicate, 'username'), true);
  assert.equal(isDuplicateKeyError(usernameDuplicate, 'playerId'), false);
  assert.equal(isDuplicateKeyError(playerIdDuplicate, 'playerId'), true);
  assert.equal(isDuplicateKeyError(usernameDuplicate), true);
  assert.equal(isDuplicateKeyError({ code: 500 }, 'username'), false);
  assert.equal(isDuplicateKeyError(null, 'username'), false);
});
